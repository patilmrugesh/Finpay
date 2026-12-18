package com.finpay.payment_service.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.IdempotencyRecord;
import com.finpay.payment_service.service.IdempotencyService;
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

    private final PaymentService paymentService;
    private final IdempotencyService idempotencyService;
    private final ObjectMapper objectMapper;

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

        // 1. Check Idempotency Record
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            var existingOpt = idempotencyService.findExisting(idempotencyKey);
            if (existingOpt.isPresent()) {
                IdempotencyRecord record = existingOpt.get();

                if ("IN_PROGRESS".equals(record.getStatus())) {
                    return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                            "status", 409,
                            "error", "Conflict",
                            "message", "A payment with this Idempotency-Key is currently being processed."
                    ));
                }

                if ("COMPLETED".equals(record.getStatus())) {
                    log.info("Idempotent replay detected for key: {}. Returning cached result.", idempotencyKey);
                    return ResponseEntity.ok()
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(record.getResponseBody());
                }
            }

            boolean locked = idempotencyService.startProcessing(idempotencyKey);
            if (!locked) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                        "status", 409,
                        "error", "Conflict",
                        "message", "Concurrent request detected for this Idempotency-Key."
                ));
            }
        }

        // 2. Process Charge
        try {
            PaymentResponse response = paymentService.processCharge(userId, request);

            if (idempotencyKey != null && !idempotencyKey.isBlank()) {
                idempotencyService.completeProcessing(
                        idempotencyKey,
                        objectMapper.writeValueAsString(response)
                );
            }

            return ResponseEntity.ok(response);
        } catch (Exception ex) {
            log.error("Charge transaction failed for idempotencyKey: {}", idempotencyKey, ex);
            if (idempotencyKey != null && !idempotencyKey.isBlank()) {
                idempotencyService.failProcessing(idempotencyKey);
            }
            throw new RuntimeException("Payment processing failed: " + ex.getMessage(), ex);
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
}