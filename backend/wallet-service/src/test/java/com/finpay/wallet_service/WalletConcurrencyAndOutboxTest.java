package com.finpay.wallet_service;

import com.finpay.wallet_service.dto.TransactionRequest;
import com.finpay.wallet_service.dto.TransferRequest;
import com.finpay.wallet_service.dto.WalletCreateRequest;
import com.finpay.wallet_service.event.OutboxPublisher;
import com.finpay.wallet_service.exception.InsufficientFundsException;
import com.finpay.wallet_service.model.OutboxEvent;
import com.finpay.wallet_service.model.Wallet;
import com.finpay.wallet_service.repository.OutboxEventRepository;
import com.finpay.wallet_service.repository.WalletRepository;
import com.finpay.wallet_service.service.WalletService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;

@SpringBootTest
@Testcontainers
class WalletConcurrencyAndOutboxTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    private WalletService walletService;

    @Autowired
    private WalletRepository walletRepository;

    @Autowired
    private OutboxEventRepository outboxEventRepository;

    @Autowired
    private OutboxPublisher outboxPublisher;

    @MockitoSpyBean
    private KafkaTemplate<String, String> kafkaTemplate;

    @BeforeEach
    void cleanDb() {
        outboxEventRepository.deleteAll();
    }

    @Test
    void concurrentWalletCreation_100Threads_createsExactlyOneWallet() throws Exception {
        UUID userId = UUID.randomUUID();
        int threads = 100;
        ExecutorService pool = Executors.newFixedThreadPool(32);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger failures = new AtomicInteger();

        for (int i = 0; i < threads; i++) {
            pool.submit(() -> {
                try {
                    start.await();
                    walletService.getBalance(userId);
                } catch (Exception e) {
                    failures.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }
        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS));
        pool.shutdown();

        assertEquals(0, failures.get());
        assertEquals(1, walletRepository.findAll().stream().filter(w -> w.getUserId().equals(userId)).count());
    }

    @Test
    void concurrentDepositsAndWithdrawals_100Operations_exactBalancePreserved() throws Exception {
        UUID userId = UUID.randomUUID();
        walletService.createWallet(new WalletCreateRequest(userId));
        walletService.deposit(userId, new TransactionRequest(new BigDecimal("1000.00"), "seed", null, "seed-" + userId));

        int totalOps = 100; // 50 deposits of 10.00 (+500), 50 withdrawals of 4.00 (-200) -> 1300.00
        ExecutorService pool = Executors.newFixedThreadPool(24);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(totalOps);
        AtomicInteger failures = new AtomicInteger();

        for (int i = 0; i < totalOps; i++) {
            final int idx = i;
            pool.submit(() -> {
                try {
                    start.await();
                    if (idx % 2 == 0) {
                        walletService.deposit(userId, new TransactionRequest(
                                new BigDecimal("10.00"), "dep", null, "dep-" + idx));
                    } else {
                        walletService.withdraw(userId, new TransactionRequest(
                                new BigDecimal("4.00"), "wd", null, "wd-" + idx));
                    }
                } catch (Exception e) {
                    failures.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }
        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS));
        pool.shutdown();

        assertEquals(0, failures.get());
        Wallet wallet = walletRepository.findByUserId(userId).orElseThrow();
        assertEquals(0, new BigDecimal("1300.00").compareTo(wallet.getBalance()));
    }

    @Test
    void concurrentOpposingP2PTransfers_100Transfers_zeroDeadlocksAndBalanceConserved() throws Exception {
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        walletService.createWallet(new WalletCreateRequest(userA));
        walletService.createWallet(new WalletCreateRequest(userB));
        walletService.deposit(userA, new TransactionRequest(new BigDecimal("1000.00"), "seedA", null, "seedA"));
        walletService.deposit(userB, new TransactionRequest(new BigDecimal("1000.00"), "seedB", null, "seedB"));

        int totalTransfers = 100; // 50 A->B (5.00), 50 B->A (3.00) -> net A: -100, B: +100
        ExecutorService pool = Executors.newFixedThreadPool(24);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(totalTransfers);
        List<Throwable> errors = new CopyOnWriteArrayList<>();

        for (int i = 0; i < totalTransfers; i++) {
            final int idx = i;
            pool.submit(() -> {
                try {
                    start.await();
                    if (idx % 2 == 0) {
                        walletService.transferFunds(userA, new TransferRequest(
                                userB, new BigDecimal("5.00"), "A->B", "tx-ab-" + idx));
                    } else {
                        walletService.transferFunds(userB, new TransferRequest(
                                userA, new BigDecimal("3.00"), "B->A", "tx-ba-" + idx));
                    }
                } catch (Throwable t) {
                    errors.add(t);
                } finally {
                    done.countDown();
                }
            });
        }
        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS));
        pool.shutdown();

        assertTrue(errors.isEmpty(), "Unexpected transfer errors/deadlocks: " + errors);
        BigDecimal balA = walletRepository.findByUserId(userA).orElseThrow().getBalance();
        BigDecimal balB = walletRepository.findByUserId(userB).orElseThrow().getBalance();

        assertEquals(0, new BigDecimal("900.00").compareTo(balA));
        assertEquals(0, new BigDecimal("1100.00").compareTo(balB));
        assertEquals(0, new BigDecimal("2000.00").compareTo(balA.add(balB)), "Total balance must be conserved");
    }

    @Test
    void insufficientBalanceProtection_100ConcurrentWithdrawals_neverGoesNegative() throws Exception {
        UUID userId = UUID.randomUUID();
        walletService.createWallet(new WalletCreateRequest(userId));
        walletService.deposit(userId, new TransactionRequest(new BigDecimal("100.00"), "seed", null, "seed-insuff"));

        int threads = 100;
        ExecutorService pool = Executors.newFixedThreadPool(24);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger succeeded = new AtomicInteger();
        AtomicInteger insufficient = new AtomicInteger();

        for (int i = 0; i < threads; i++) {
            final int idx = i;
            pool.submit(() -> {
                try {
                    start.await();
                    walletService.withdraw(userId, new TransactionRequest(
                            new BigDecimal("15.00"), "wd", null, "wd-insuff-" + idx));
                    succeeded.incrementAndGet();
                } catch (InsufficientFundsException e) {
                    insufficient.incrementAndGet();
                } catch (Exception e) {
                    fail("Unexpected exception: " + e.getMessage());
                } finally {
                    done.countDown();
                }
            });
        }
        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS));
        pool.shutdown();

        assertEquals(6, succeeded.get());
        assertEquals(94, insufficient.get());
        BigDecimal finalBal = walletRepository.findByUserId(userId).orElseThrow().getBalance();
        assertEquals(0, new BigDecimal("10.00").compareTo(finalBal));
    }

    @Test
    void databaseRollback_producesZeroPhantomOutboxEvents() {
        UUID userId = UUID.randomUUID();
        walletService.createWallet(new WalletCreateRequest(userId));
        outboxEventRepository.deleteAll();

        assertThrows(InsufficientFundsException.class, () ->
                walletService.withdraw(userId, new TransactionRequest(
                        new BigDecimal("50.00"), "should-rollback", null, "rb-1")));

        assertEquals(0, outboxEventRepository.count(), "Rolled back withdrawal must leave 0 outbox events");
    }

    @Test
    void kafkaOutageAndRecovery_outboxRetriesThenPublishes() {
        UUID userId = UUID.randomUUID();
        walletService.createWallet(new WalletCreateRequest(userId));
        outboxEventRepository.deleteAll();

        walletService.deposit(userId, new TransactionRequest(
                new BigDecimal("250.00"), "outage-test", null, "outage-ref-1"));

        List<OutboxEvent> pending = outboxEventRepository.findAll();
        assertEquals(1, pending.size());
        UUID eventId = pending.get(0).getId();
        assertEquals("PENDING", pending.get(0).getStatus());

        // Simulate Kafka outage
        doThrow(new RuntimeException("Kafka broker unreachable"))
                .when(kafkaTemplate).send(anyString(), anyString(), anyString());

        outboxPublisher.publishPendingEvents();

        OutboxEvent afterOutage = outboxEventRepository.findById(eventId).orElseThrow();
        assertEquals("PENDING", afterOutage.getStatus());
        assertEquals(1, afterOutage.getRetryCount());
        assertNull(afterOutage.getPublishedAt());

        // Simulate Kafka recovery (bypassing backoff wait by resetting nextAttemptAt)
        afterOutage.setNextAttemptAt(java.time.Instant.now().minusSeconds(1));
        outboxEventRepository.save(afterOutage);

        CompletableFuture<?> completedFuture = CompletableFuture.completedFuture(null);
        doReturn(completedFuture).when(kafkaTemplate).send(anyString(), anyString(), anyString());

        outboxPublisher.publishPendingEvents();

        OutboxEvent afterRecovery = outboxEventRepository.findById(eventId).orElseThrow();
        assertEquals("PUBLISHED", afterRecovery.getStatus());
        assertNotNull(afterRecovery.getPublishedAt());
    }

    @Test
    void multipleOutboxPublishers_concurrentlyPublish20Events_eachPublishedOnce() throws Exception {
        UUID userId = UUID.randomUUID();
        walletService.createWallet(new WalletCreateRequest(userId));
        outboxEventRepository.deleteAll();

        for (int i = 0; i < 20; i++) {
            walletService.deposit(userId, new TransactionRequest(
                    new BigDecimal("10.00"), "multi-pub-" + i, null, "mp-" + i));
        }
        assertEquals(20, outboxEventRepository.countByStatus("PENDING"));

        ConcurrentHashMap<String, AtomicInteger> sendCounts = new ConcurrentHashMap<>();
        org.mockito.Mockito.doAnswer(inv -> {
            String payload = inv.getArgument(2, String.class);
            sendCounts.computeIfAbsent(payload, k -> new AtomicInteger()).incrementAndGet();
            return CompletableFuture.completedFuture(null);
        }).when(kafkaTemplate).send(anyString(), anyString(), anyString());

        int publishers = 4;
        ExecutorService pool = Executors.newFixedThreadPool(publishers);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(publishers);
        for (int i = 0; i < publishers; i++) {
            pool.submit(() -> {
                try {
                    start.await();
                    outboxPublisher.publishPendingEvents();
                } catch (Exception ignored) {
                } finally {
                    done.countDown();
                }
            });
        }
        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS));
        pool.shutdown();

        assertEquals(20, outboxEventRepository.countByStatus("PUBLISHED"));
        assertEquals(0, outboxEventRepository.countByStatus("PENDING"));
        assertEquals(20, sendCounts.size());
        sendCounts.values().forEach(count -> assertEquals(1, count.get()));
    }
}
