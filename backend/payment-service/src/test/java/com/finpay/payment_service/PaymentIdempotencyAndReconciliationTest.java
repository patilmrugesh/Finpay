package com.finpay.payment_service;

import com.finpay.payment_service.client.WalletClient;
import com.finpay.payment_service.controller.PaymentController;
import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.IdempotencyRecord;
import com.finpay.payment_service.model.Payment;
import com.finpay.payment_service.model.PaymentMethod;
import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.repository.IdempotencyRecordRepository;
import com.finpay.payment_service.repository.PaymentRepository;
import com.finpay.payment_service.service.IdempotencyService;
import com.finpay.payment_service.service.PaymentReconciliationService;
import feign.Request;
import feign.RetryableException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@SpringBootTest
@Testcontainers
@TestPropertySource(properties = {
        "payment.reconciliation.interval-ms=600000",
        "payment.idempotency.stale-timeout-seconds=5"
})
class PaymentIdempotencyAndReconciliationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    private PaymentController paymentController;

    @Autowired
    private PaymentRepository paymentRepository;

    @Autowired
    private IdempotencyRecordRepository idempotencyRepository;

    @Autowired
    private IdempotencyService idempotencyService;

    @Autowired
    private PaymentReconciliationService reconciliationService;

    @Autowired
    private com.finpay.payment_service.service.PaymentService paymentService;

    @MockitoBean
    private WalletClient walletClient;

    @BeforeEach
    void setUp() {
        idempotencyRepository.deleteAll();
        paymentRepository.deleteAll();
        reset(walletClient);
    }

    private PaymentRequest chargeReq(String amount, PaymentMethod method) {
        PaymentRequest r = new PaymentRequest();
        r.setAmount(new BigDecimal(amount));
        r.setCurrency("INR");
        r.setPaymentMethod(method);
        return r;
    }

    @Test
    void concurrentDuplicatePaymentRequests_100Threads_creditsWalletOnlyOnce() throws Exception {
        UUID userId = UUID.randomUUID();
        String key = "dup-100-" + UUID.randomUUID();

        when(walletClient.deposit(eq(userId), any(), eq(userId)))
                .thenAnswer(inv -> {
                    Thread.sleep(50);
                    return new WalletClient.TransactionResponse(
                            UUID.randomUUID(), new BigDecimal("250.00"), "DEPOSIT", new BigDecimal("250.00"), Instant.now());
                });

        int threads = 100;
        ExecutorService pool = Executors.newFixedThreadPool(32);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger okCount = new AtomicInteger();
        AtomicInteger conflictCount = new AtomicInteger();

        for (int i = 0; i < threads; i++) {
            pool.submit(() -> {
                try {
                    start.await();
                    ResponseEntity<?> resp = paymentController.chargePayment(
                            key, userId.toString(), chargeReq("250.00", PaymentMethod.UPI));
                    if (resp.getStatusCode().value() == 200) okCount.incrementAndGet();
                    else if (resp.getStatusCode().value() == 409) conflictCount.incrementAndGet();
                } catch (Exception e) {
                    fail("Unexpected error: " + e.getMessage());
                } finally {
                    done.countDown();
                }
            });
        }
        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS));
        pool.shutdown();

        verify(walletClient, times(1)).deposit(eq(userId), any(), eq(userId));
        assertTrue(okCount.get() >= 1);
        assertEquals(threads, okCount.get() + conflictCount.get());
        assertEquals(1, paymentRepository.findByUserIdOrderByCreatedAtDesc(userId).size());
    }

    @Test
    void sameIdempotencyKeyWithDifferentPayload_returns409Conflict() {
        UUID userId = UUID.randomUUID();
        String key = "conflict-payload-" + UUID.randomUUID();

        when(walletClient.deposit(eq(userId), any(), eq(userId)))
                .thenReturn(new WalletClient.TransactionResponse(
                        UUID.randomUUID(), new BigDecimal("100.00"), "DEPOSIT", new BigDecimal("100.00"), Instant.now()));

        ResponseEntity<?> first = paymentController.chargePayment(
                key, userId.toString(), chargeReq("100.00", PaymentMethod.UPI));
        assertEquals(200, first.getStatusCode().value());

        ResponseEntity<?> second = paymentController.chargePayment(
                key, userId.toString(), chargeReq("999.00", PaymentMethod.UPI));
        assertEquals(409, second.getStatusCode().value());
        verify(walletClient, times(1)).deposit(eq(userId), any(), eq(userId));
    }

    @Test
    void crossUserIdempotencyKeyIsolation_allowsSameKeyPerUser() {
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        String sharedKey = "shared-key-1";

        when(walletClient.deposit(any(), any(), any()))
                .thenReturn(new WalletClient.TransactionResponse(
                        UUID.randomUUID(), new BigDecimal("100.00"), "DEPOSIT", new BigDecimal("100.00"), Instant.now()));

        assertEquals(200, paymentController.chargePayment(
                sharedKey, userA.toString(), chargeReq("100.00", PaymentMethod.UPI)).getStatusCode().value());
        assertEquals(200, paymentController.chargePayment(
                sharedKey, userB.toString(), chargeReq("100.00", PaymentMethod.UPI)).getStatusCode().value());

        verify(walletClient, times(1)).deposit(eq(userA), any(), eq(userA));
        verify(walletClient, times(1)).deposit(eq(userB), any(), eq(userB));
    }

    @Test
    void paymentTimeoutAfterWalletCommit_marksPendingReconciliation_notFailed() {
        UUID userId = UUID.randomUUID();
        String key = "timeout-" + UUID.randomUUID();

        Request dummyReq = Request.create(Request.HttpMethod.POST, "/api/wallet/deposit",
                Map.of(), null, StandardCharsets.UTF_8, null);
        when(walletClient.deposit(eq(userId), any(), eq(userId)))
                .thenThrow(new RetryableException(504, "Read timed out", Request.HttpMethod.POST, 100L, dummyReq));

        ResponseEntity<?> resp = paymentController.chargePayment(
                key, userId.toString(), chargeReq("300.00", PaymentMethod.CREDIT_CARD));

        assertEquals(202, resp.getStatusCode().value());
        PaymentResponse body = assertInstanceOf(PaymentResponse.class, resp.getBody());
        assertEquals(PaymentStatus.PENDING_RECONCILIATION, body.getStatus());

        Payment saved = paymentRepository.findById(body.getPaymentId()).orElseThrow();
        assertEquals(PaymentStatus.PENDING_RECONCILIATION, saved.getStatus());
    }

    @Test
    void staleInProgressRecovery_afterSimulatedRestart_succeedsSafely() {
        UUID userId = UUID.randomUUID();
        String key = "stale-restart-" + UUID.randomUUID();
        PaymentRequest req = chargeReq("150.00", PaymentMethod.NET_BANKING);
        String hash = idempotencyService.hashRequest(req);

        IdempotencyRecord stale = idempotencyRepository.saveAndFlush(IdempotencyRecord.builder()
                .userId(userId)
                .operation("CHARGE")
                .idempotencyKey(key)
                .requestHash(hash)
                .status("IN_PROGRESS")
                .createdAt(LocalDateTime.now().minusMinutes(5))
                .updatedAt(LocalDateTime.now().minusMinutes(5))
                .build());

        when(walletClient.deposit(eq(userId), any(), eq(userId)))
                .thenReturn(new WalletClient.TransactionResponse(
                        UUID.randomUUID(), new BigDecimal("150.00"), "DEPOSIT", new BigDecimal("150.00"), Instant.now()));

        ResponseEntity<?> resp = paymentController.chargePayment(key, userId.toString(), req);
        assertEquals(200, resp.getStatusCode().value());

        IdempotencyRecord recovered = idempotencyRepository.findById(stale.getId()).orElseThrow();
        assertEquals("COMPLETED", recovered.getStatus());
        assertEquals(200, recovered.getHttpStatus());
    }

    @Test
    void stalePaymentReconciliation_resolvesPendingToSuccessWhenWalletConfirmed() {
        UUID userId = UUID.randomUUID();
        String key = "reconcile-" + UUID.randomUUID();

        Request dummyReq = Request.create(Request.HttpMethod.POST, "/api/wallet/deposit",
                Map.of(), null, StandardCharsets.UTF_8, null);
        when(walletClient.deposit(eq(userId), any(), eq(userId)))
                .thenThrow(new RetryableException(504, "Read timed out", Request.HttpMethod.POST, 100L, dummyReq));

        ResponseEntity<?> initial = paymentController.chargePayment(
                key, userId.toString(), chargeReq("400.00", PaymentMethod.UPI));
        assertEquals(202, initial.getStatusCode().value());
        PaymentResponse pendingBody = assertInstanceOf(PaymentResponse.class, initial.getBody());

        // Wallet actually committed the transaction! Reconciliation lookup confirms it:
        when(walletClient.findTransactionByReference(eq(userId), eq(pendingBody.getExternalTransactionReference()), eq(userId)))
                .thenReturn(new WalletClient.TransactionHistoryResponse(
                        UUID.randomUUID(), "DEPOSIT", new BigDecimal("400.00"),
                        null, "Top-up", pendingBody.getExternalTransactionReference(), Instant.now()));

        reconciliationService.reconcilePendingPayments();

        Payment reconciled = paymentRepository.findById(pendingBody.getPaymentId()).orElseThrow();
        assertEquals(PaymentStatus.SUCCESS, reconciled.getStatus());

        IdempotencyRecord idem = idempotencyRepository.findByPaymentId(pendingBody.getPaymentId()).orElseThrow();
        assertEquals("COMPLETED", idem.getStatus());
        assertEquals(200, idem.getHttpStatus());
    }

    @Test
    void terminalSuccessPayment_cannotRegressToFailedOrPending() {
        UUID userId = UUID.randomUUID();
        when(walletClient.deposit(eq(userId), any(), eq(userId)))
                .thenReturn(new WalletClient.TransactionResponse(
                        UUID.randomUUID(), new BigDecimal("200.00"), "DEPOSIT", new BigDecimal("200.00"), Instant.now()));

        ResponseEntity<?> resp = paymentController.chargePayment(
                "term-" + UUID.randomUUID(), userId.toString(), chargeReq("200.00", PaymentMethod.UPI));
        PaymentResponse body = assertInstanceOf(PaymentResponse.class, resp.getBody());
        assertEquals(PaymentStatus.SUCCESS, body.getStatus());

        paymentService.updatePaymentStatus(body.getPaymentId(), PaymentStatus.FAILED, "stale failure");
        paymentService.updatePaymentStatus(body.getPaymentId(), PaymentStatus.PENDING_RECONCILIATION, "stale pending");

        Payment persisted = paymentRepository.findById(body.getPaymentId()).orElseThrow();
        assertEquals(PaymentStatus.SUCCESS, persisted.getStatus());
        assertNull(persisted.getFailureReason());
    }
}
