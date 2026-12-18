package com.finpay.payment_service.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.payment_service.client.WalletClient;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.Payment;
import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.repository.PaymentRepository;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentReconciliationService {

    private final PaymentRepository paymentRepository;
    private final WalletClient walletClient;
    private final PaymentService paymentService;
    private final IdempotencyService idempotencyService;
    private final ObjectMapper objectMapper;

    @Value("${payment.reconciliation.max-attempts:5}")
    private int maxAttempts;

    @Value("${payment.reconciliation.stale-initiated-seconds:60}")
    private long staleInitiatedSeconds;

    @Scheduled(fixedDelayString = "${payment.reconciliation.interval-ms:15000}")
    public void reconcilePendingPayments() {
        List<Payment> pending = paymentRepository.findByStatusIn(List.of(PaymentStatus.PENDING_RECONCILIATION));
        LocalDateTime staleCutoff = LocalDateTime.now().minusSeconds(staleInitiatedSeconds);
        List<Payment> staleInitiated = paymentRepository.findByStatusInAndUpdatedAtBefore(
                List.of(PaymentStatus.INITIATED, PaymentStatus.PROCESSING), staleCutoff);

        for (Payment payment : pending) {
            reconcileSingle(payment);
        }
        for (Payment payment : staleInitiated) {
            reconcileSingle(payment);
        }
    }

    public void reconcileSingle(Payment payment) {
        String ref = payment.getExternalTransactionReference();
        if (ref == null || ref.isBlank()) {
            markDefinitiveFailure(payment, "Missing external transaction reference during reconciliation");
            return;
        }

        try {
            walletClient.findTransactionByReference(payment.getUserId(), ref, payment.getUserId());
            log.info("Reconciliation confirmed wallet credit for paymentId={}, ref={}. Marking SUCCESS.",
                    payment.getId(), ref);
            markSuccess(payment);
        } catch (FeignException.NotFound notFound) {
            int attempts = payment.getReconciliationAttempts() + 1;
            payment.setReconciliationAttempts(attempts);
            paymentRepository.save(payment);

            if (attempts > maxAttempts) {
                log.warn("Reconciliation exhausted ({} attempts) and wallet not credited for paymentId={}, ref={}. Marking FAILED.",
                        attempts, payment.getId(), ref);
                markDefinitiveFailure(payment, "Reconciliation confirmed wallet was not credited after max attempts");
                return;
            }

            try {
                log.info("Reconciliation replaying idempotent wallet deposit for paymentId={}, ref={}, attempt={}",
                        payment.getId(), ref, attempts);
                walletClient.deposit(
                        payment.getUserId(),
                        new WalletClient.TransactionRequest(
                                payment.getAmount(),
                                null,
                                "Top-up via " + payment.getPaymentMethod(),
                                ref
                        ),
                        payment.getUserId()
                );
                markSuccess(payment);
            } catch (Exception replayEx) {
                log.warn("Reconciliation replay attempt {} failed for paymentId={}: {}",
                        attempts, payment.getId(), replayEx.getMessage());
            }
        } catch (Exception ex) {
            int attempts = payment.getReconciliationAttempts() + 1;
            payment.setReconciliationAttempts(attempts);
            paymentRepository.save(payment);
            log.warn("Reconciliation lookup deferred for paymentId={} (attempt {}): {}",
                    payment.getId(), attempts, ex.getMessage());
        }
    }

    private void markSuccess(Payment payment) {
        PaymentResponse resp = paymentService.updatePaymentStatus(payment.getId(), PaymentStatus.SUCCESS, null);
        updateIdempotency(payment.getId(), 200, resp);
    }

    private void markDefinitiveFailure(Payment payment, String reason) {
        PaymentResponse resp = paymentService.updatePaymentStatus(payment.getId(), PaymentStatus.FAILED, reason);
        updateIdempotency(payment.getId(), 200, resp);
    }

    private void updateIdempotency(java.util.UUID paymentId, int status, PaymentResponse resp) {
        try {
            idempotencyService.updateCompletedByPaymentId(paymentId, status, objectMapper.writeValueAsString(resp));
        } catch (Exception e) {
            log.warn("Failed to update idempotency record for paymentId={}: {}", paymentId, e.getMessage());
        }
    }
}
