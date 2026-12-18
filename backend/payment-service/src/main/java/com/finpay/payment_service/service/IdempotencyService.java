package com.finpay.payment_service.service;

import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.model.IdempotencyRecord;
import com.finpay.payment_service.repository.IdempotencyRecordRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

@Service
public class IdempotencyService {

    private final IdempotencyRecordRepository repository;
    private final TransactionTemplate transactionTemplate;
    private final long staleTimeoutSeconds;

    public IdempotencyService(
            IdempotencyRecordRepository repository,
            PlatformTransactionManager transactionManager,
            @Value("${payment.idempotency.stale-timeout-seconds:30}") long staleTimeoutSeconds) {
        this.repository = repository;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        this.staleTimeoutSeconds = staleTimeoutSeconds;
    }

    public sealed interface AcquireResult permits Acquired, Replay, InProgress, Conflict {}
    public record Acquired(UUID recordId) implements AcquireResult {}
    public record Replay(int httpStatus, String responseBody) implements AcquireResult {}
    public record InProgress() implements AcquireResult {}
    public record Conflict(String message) implements AcquireResult {}

    public String hashRequest(PaymentRequest request) {
        String normalizedAmount = request.getAmount() != null
                ? request.getAmount().stripTrailingZeros().toPlainString()
                : "";
        String currency = request.getCurrency() != null
                ? request.getCurrency().trim().toUpperCase()
                : "INR";
        String method = request.getPaymentMethod() != null
                ? request.getPaymentMethod().name()
                : "";
        String card = request.getCardNumber() != null ? request.getCardNumber().trim() : "";
        String upi = request.getUpiId() != null ? request.getUpiId().trim() : "";

        String canonical = String.join("|", normalizedAmount, currency, method, card, upi);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(canonical.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }

    public AcquireResult acquireOrReplay(UUID userId, String operation, String idempotencyKey, String requestHash) {
        LocalDateTime now = LocalDateTime.now();
        Optional<IdempotencyRecord> existingOpt =
                repository.findByUserIdAndOperationAndIdempotencyKey(userId, operation, idempotencyKey);

        if (existingOpt.isPresent()) {
            return transactionTemplate.execute(status -> handleExisting(existingOpt.get(), requestHash, now));
        }

        try {
            IdempotencyRecord saved = transactionTemplate.execute(status -> {
                IdempotencyRecord record = IdempotencyRecord.builder()
                        .userId(userId)
                        .operation(operation)
                        .idempotencyKey(idempotencyKey)
                        .requestHash(requestHash)
                        .status("IN_PROGRESS")
                        .createdAt(now)
                        .updatedAt(now)
                        .build();
                return repository.saveAndFlush(record);
            });
            return new Acquired(saved.getId());
        } catch (DataIntegrityViolationException e) {
            IdempotencyRecord raceWinner = repository
                    .findByUserIdAndOperationAndIdempotencyKey(userId, operation, idempotencyKey)
                    .orElseThrow(() -> e);
            return transactionTemplate.execute(status -> handleExisting(raceWinner, requestHash, now));
        }
    }

    private AcquireResult handleExisting(IdempotencyRecord record, String requestHash, LocalDateTime now) {
        if (!record.getRequestHash().equals(requestHash)) {
            return new Conflict("Idempotency-Key was already used with a different request payload.");
        }
        if ("COMPLETED".equals(record.getStatus())) {
            int status = record.getHttpStatus() != null ? record.getHttpStatus() : 200;
            return new Replay(status, record.getResponseBody());
        }
        if ("PENDING_RECONCILIATION".equals(record.getStatus())) {
            int status = record.getHttpStatus() != null ? record.getHttpStatus() : 202;
            return new Replay(status, record.getResponseBody());
        }
        if ("IN_PROGRESS".equals(record.getStatus())) {
            LocalDateTime cutoff = now.minusSeconds(staleTimeoutSeconds);
            if (record.getUpdatedAt().isBefore(cutoff)) {
                int claimed = repository.claimStaleInProgress(record.getId(), cutoff, now);
                if (claimed == 1) {
                    return new Acquired(record.getId());
                }
            }
            return new InProgress();
        }
        return new InProgress();
    }

    @Transactional
    public void completeProcessing(UUID recordId, int httpStatus, String responseJson, UUID paymentId) {
        repository.findById(recordId).ifPresent(record -> {
            record.setStatus("COMPLETED");
            record.setHttpStatus(httpStatus);
            record.setResponseBody(responseJson);
            record.setPaymentId(paymentId);
            record.setUpdatedAt(LocalDateTime.now());
            repository.save(record);
        });
    }

    @Transactional
    public void markPendingReconciliation(UUID recordId, String responseJson, UUID paymentId) {
        repository.findById(recordId).ifPresent(record -> {
            record.setStatus("PENDING_RECONCILIATION");
            record.setHttpStatus(202);
            record.setResponseBody(responseJson);
            record.setPaymentId(paymentId);
            record.setUpdatedAt(LocalDateTime.now());
            repository.save(record);
        });
    }

    @Transactional
    public void updateCompletedByPaymentId(UUID paymentId, int httpStatus, String responseJson) {
        repository.findByPaymentId(paymentId).ifPresent(record -> {
            record.setStatus("COMPLETED");
            record.setHttpStatus(httpStatus);
            record.setResponseBody(responseJson);
            record.setUpdatedAt(LocalDateTime.now());
            repository.save(record);
        });
    }

    @Transactional
    public void failProcessing(UUID recordId) {
        repository.deleteById(recordId);
    }
}
