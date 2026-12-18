package com.finpay.payment_service.service;

import com.finpay.payment_service.client.WalletClient;
import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.Payment;
import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.repository.PaymentRepository;
import feign.FeignException;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final WalletClient walletClient;
    private final CircuitBreakerRegistry circuitBreakerRegistry;

    public PaymentResponse processCharge(UUID userId, PaymentRequest request) {
        return processCharge(userId, request, null);
    }

    // NO @Transactional here: network I/O won't hold the DB connection open
    public PaymentResponse processCharge(UUID userId, PaymentRequest request, UUID idempotencyRecordId) {
        log.info("Initiating payment charge for userId: {}, amount: {}", userId, request.getAmount());

        // 1. Persist initial state in its own short-lived transaction
        String deterministicRef = idempotencyRecordId != null
                ? "IDEM-" + idempotencyRecordId
                : "MOCK-TXN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        Payment payment = recordInitialPayment(userId, request, deterministicRef);

        try {
            // 2. Mock Gateway Authorization Simulation
            boolean gatewayApproved = simulateExternalGateway(request);

            if (!gatewayApproved) {
                return updatePaymentStatus(payment.getId(), PaymentStatus.FAILED, "Declined by issuing bank / mock gateway");
            }

            // 3. Outbound Feign Call protected by Circuit Breaker without holding DB lock
            CircuitBreaker cb = circuitBreakerRegistry.circuitBreaker("walletServiceCircuitBreaker");
            cb.executeSupplier(() -> walletClient.deposit(
                    userId,
                    new WalletClient.TransactionRequest(
                            request.getAmount(),
                            null,
                            "Top-up via " + request.getPaymentMethod(),
                            payment.getExternalTransactionReference()
                    ),
                    userId
            ));

            // 4. Mark SUCCESS in its own short-lived transaction
            return updatePaymentStatus(payment.getId(), PaymentStatus.SUCCESS, null);

        } catch (CallNotPermittedException ex) {
            log.warn("Wallet circuit breaker open for paymentId: {}. Marking PENDING_RECONCILIATION.", payment.getId());
            return updatePaymentStatus(payment.getId(), PaymentStatus.PENDING_RECONCILIATION,
                    "Wallet service circuit breaker open; pending reconciliation");
        } catch (FeignException ex) {
            if (ex.status() >= 400 && ex.status() < 500) {
                log.error("Definitive 4xx wallet rejection for paymentId: {}: {}", payment.getId(), ex.getMessage());
                return updatePaymentStatus(payment.getId(), PaymentStatus.FAILED,
                        "Wallet rejected deposit: HTTP " + ex.status());
            }
            log.warn("Uncertain wallet outcome (HTTP {} / timeout) for paymentId: {}. Marking PENDING_RECONCILIATION.",
                    ex.status(), payment.getId(), ex);
            return updatePaymentStatus(payment.getId(), PaymentStatus.PENDING_RECONCILIATION,
                    "Uncertain wallet outcome; pending reconciliation: " + ex.getMessage());
        } catch (Exception ex) {
            log.warn("Uncertain payment orchestration error for paymentId: {}. Marking PENDING_RECONCILIATION.",
                    payment.getId(), ex);
            return updatePaymentStatus(payment.getId(), PaymentStatus.PENDING_RECONCILIATION,
                    "Uncertain wallet outcome; pending reconciliation: " + ex.getMessage());
        }
    }

    @Transactional
    public Payment recordInitialPayment(UUID userId, PaymentRequest request, String externalRef) {
        Payment payment = Payment.builder()
                .userId(userId)
                .amount(request.getAmount())
                .currency(request.getCurrency() != null ? request.getCurrency() : "INR")
                .paymentMethod(request.getPaymentMethod())
                .status(PaymentStatus.INITIATED)
                .externalTransactionReference(externalRef)
                .build();
        return paymentRepository.save(payment);
    }

    @Transactional
    public PaymentResponse updatePaymentStatus(UUID paymentId, PaymentStatus targetStatus, String failureReason) {
        Payment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new IllegalStateException("Payment record not found: " + paymentId));

        PaymentStatus current = payment.getStatus();
        if (current == PaymentStatus.SUCCESS || current == PaymentStatus.FAILED) {
            log.warn("Ignoring state transition {} -> {} for terminal paymentId={}", current, targetStatus, paymentId);
            return mapToResponse(payment);
        }

        payment.setStatus(targetStatus);
        payment.setFailureReason(failureReason);
        paymentRepository.save(payment);
        return mapToResponse(payment);
    }

    public List<PaymentResponse> getUserPayments(UUID userId) {
        return paymentRepository.findByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(this::mapToResponse)
                .toList();
    }

    public org.springframework.data.domain.Page<PaymentResponse> getUserPaymentsPaged(
            UUID userId, org.springframework.data.domain.Pageable pageable) {
        return paymentRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable)
                .map(this::mapToResponse);
    }

    private boolean simulateExternalGateway(PaymentRequest request) {
        return request.getAmount().remainder(new BigDecimal("1000")).compareTo(new BigDecimal("999.00")) != 0;
    }

    public PaymentResponse mapToResponse(Payment payment) {
        return PaymentResponse.builder()
                .paymentId(payment.getId())
                .userId(payment.getUserId())
                .amount(payment.getAmount())
                .currency(payment.getCurrency())
                .paymentMethod(payment.getPaymentMethod())
                .status(payment.getStatus())
                .externalTransactionReference(payment.getExternalTransactionReference())
                .failureReason(payment.getFailureReason())
                .timestamp(payment.getCreatedAt() != null ? payment.getCreatedAt() : LocalDateTime.now())
                .build();
    }
}
