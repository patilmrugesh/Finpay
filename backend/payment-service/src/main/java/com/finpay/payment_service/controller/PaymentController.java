package com.finpay.payment_service.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.service.IdempotencyService;
import com.finpay.payment_service.service.IdempotencyService.Acquired;
import com.finpay.payment_service.service.IdempotencyService.Conflict;
import com.finpay.payment_service.service.IdempotencyService.InProgress;
import com.finpay.payment_service.service.IdempotencyService.Replay;
import com.finpay.payment_service.service.PaymentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
@Slf4j
public class PaymentController {

    private static final String OPERATION_CHARGE = "CHARGE";

    private final PaymentService paymentService;
    private final IdempotencyService idempotencyService;
    private final ObjectMapper objectMapper;
    private final com.finpay.payment_service.repository.PaymentRepository paymentRepository;

    @GetMapping("/internal/telemetry")
    public ResponseEntity<Map<String, Object>> internalTelemetry() {
        return ResponseEntity.ok(Map.of(
                "totalPayments", paymentRepository.count(),
                "pendingReconciliation", paymentRepository.findByStatusIn(java.util.List.of(PaymentStatus.PENDING_RECONCILIATION)).size(),
                "successPayments", paymentRepository.findByStatusIn(java.util.List.of(PaymentStatus.SUCCESS)).size(),
                "failedPayments", paymentRepository.findByStatusIn(java.util.List.of(PaymentStatus.FAILED)).size()
        ));
    }

    @PostMapping("/charge")
    public ResponseEntity<?> chargePayment(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestHeader(value = "X-User-Id", required = false) String headerUserId,
            @Valid @RequestBody PaymentRequest request) {

        if (headerUserId == null || headerUserId.isBlank()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                    "status", 400,
                    "error", "Bad Request",
                    "message", "Missing X-User-Id header."
            ));
        }

        UUID userId;
        try {
            userId = UUID.fromString(headerUserId);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                    "status", 400,
                    "error", "Bad Request",
                    "message", "Invalid UUID in X-User-Id header."
            ));
        }

        UUID idempotencyRecordId = null;
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            String requestHash = idempotencyService.hashRequest(request);
            IdempotencyService.AcquireResult result =
                    idempotencyService.acquireOrReplay(userId, OPERATION_CHARGE, idempotencyKey, requestHash);

            switch (result) {
                case Conflict conflict -> {
                    return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                            "status", 409,
                            "error", "Conflict",
                            "message", conflict.message()
                    ));
                }
                case InProgress ignored -> {
                    return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                            "status", 409,
                            "error", "Conflict",
                            "message", "A payment with this Idempotency-Key is currently being processed."
                    ));
                }
                case Replay replay -> {
                    log.info("Idempotent replay detected for user={}, key={}. Returning cached status {}.",
                            userId, idempotencyKey, replay.httpStatus());
                    return ResponseEntity.status(replay.httpStatus())
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(replay.responseBody());
                }
                case Acquired acquired -> idempotencyRecordId = acquired.recordId();
            }
        }

        try {
            PaymentResponse response = paymentService.processCharge(userId, request, idempotencyRecordId);
            int httpStatus = response.getStatus() == PaymentStatus.PENDING_RECONCILIATION
                    ? HttpStatus.ACCEPTED.value()
                    : HttpStatus.OK.value();

            if (idempotencyRecordId != null) {
                String json = objectMapper.writeValueAsString(response);
                if (response.getStatus() == PaymentStatus.PENDING_RECONCILIATION) {
                    idempotencyService.markPendingReconciliation(idempotencyRecordId, json, response.getPaymentId());
                } else {
                    idempotencyService.completeProcessing(idempotencyRecordId, httpStatus, json, response.getPaymentId());
                }
            }

            return ResponseEntity.status(httpStatus).body(response);
        } catch (Exception ex) {
            log.error("Charge transaction failed unexpectedly for idempotencyKey: {}", idempotencyKey, ex);
            if (idempotencyRecordId != null) {
                idempotencyService.failProcessing(idempotencyRecordId);
            }
            throw new RuntimeException("Payment processing failed", ex);
        }
    }

    @GetMapping("/history")
    public ResponseEntity<?> getPaymentHistory(
            @RequestHeader(value = "X-User-Id", required = false) String headerUserId) {
        if (headerUserId == null || headerUserId.isBlank()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                    "status", 400,
                    "error", "Bad Request",
                    "message", "Missing X-User-Id header."
            ));
        }
        return ResponseEntity.ok(paymentService.getUserPayments(UUID.fromString(headerUserId)));
    }

    @GetMapping("/history/paged")
    public ResponseEntity<?> getPaymentHistoryPaged(
            @RequestHeader(value = "X-User-Id", required = false) String headerUserId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (headerUserId == null || headerUserId.isBlank()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                    "status", 400,
                    "error", "Bad Request",
                    "message", "Missing X-User-Id header."
            ));
        }
        int boundedSize = Math.min(Math.max(size, 1), 100);
        return ResponseEntity.ok(paymentService.getUserPaymentsPaged(
                UUID.fromString(headerUserId),
                org.springframework.data.domain.PageRequest.of(Math.max(page, 0), boundedSize)));
    }
}
