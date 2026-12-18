package com.finpay.wallet_service.controller;

import com.finpay.wallet_service.dto.*;
import com.finpay.wallet_service.exception.UnauthorizedWalletAccessException;
import com.finpay.wallet_service.service.WalletService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/wallet")
@RequiredArgsConstructor
public class WalletController {

    private final WalletService walletService;
    private final com.finpay.wallet_service.repository.OutboxEventRepository outboxEventRepository;
    private final com.finpay.wallet_service.repository.WalletRepository walletRepository;
    private final com.finpay.wallet_service.repository.WalletTransactionRepository transactionRepository;

    @GetMapping("/internal/telemetry")
    public ResponseEntity<java.util.Map<String, Object>> internalTelemetry() {
        return ResponseEntity.ok(java.util.Map.of(
                "outboxPending", outboxEventRepository.countByStatus("PENDING"),
                "outboxPublished", outboxEventRepository.countByStatus("PUBLISHED"),
                "outboxFailed", outboxEventRepository.countByStatus("FAILED"),
                "totalWallets", walletRepository.count(),
                "totalTransactions", transactionRepository.count()
        ));
    }

    private void verifyOwnership(UUID authenticatedUserId, UUID targetUserId) {
        if (!authenticatedUserId.equals(targetUserId)) {
            throw new UnauthorizedWalletAccessException("Access denied: you do not own this wallet.");
        }
    }

    @PostMapping("/{userId}/transfer")
    public ResponseEntity<TransferResponse> transferFunds(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @PathVariable UUID userId,
            @Valid @RequestBody TransferRequest request) {
        verifyOwnership(authenticatedUserId, userId);
        String refId = (idempotencyKey != null && !idempotencyKey.isBlank()) ? idempotencyKey : request.referenceId();
        TransferRequest effectiveRequest = new TransferRequest(
                request.recipientUserId(),
                request.recipientFinpayId(),
                request.amount(),
                request.description(),
                request.note(),
                refId);
        TransferResponse response = walletService.transferFunds(userId, effectiveRequest);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/{userId}/contacts")
    public ResponseEntity<List<ContactSummaryResponse>> getRecentContacts(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId) {
        verifyOwnership(authenticatedUserId, userId);
        return ResponseEntity.ok(walletService.getRecentContacts(userId));
    }

    @GetMapping("/{userId}/conversations/{peerUserId}")
    public ResponseEntity<org.springframework.data.domain.Page<TransactionHistoryResponse>> getConversationHistory(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId,
            @PathVariable UUID peerUserId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        verifyOwnership(authenticatedUserId, userId);
        int boundedSize = Math.min(Math.max(size, 1), 100);
        return ResponseEntity.ok(walletService.getConversationHistory(
                userId, peerUserId, org.springframework.data.domain.PageRequest.of(Math.max(page, 0), boundedSize)));
    }

    @PostMapping("/create")
    public ResponseEntity<WalletResponse> createWallet(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @Valid @RequestBody WalletCreateRequest request) {
        verifyOwnership(authenticatedUserId, request.userId());
        WalletResponse response = walletService.createWallet(request);
        return new ResponseEntity<>(response, HttpStatus.CREATED);
    }

    @GetMapping("/{userId}/balance")
    public ResponseEntity<BalanceResponse> getBalance(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId) {
        verifyOwnership(authenticatedUserId, userId);
        BalanceResponse response = walletService.getBalance(userId);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{userId}/deposit")
    public ResponseEntity<TransactionResponse> deposit(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @PathVariable UUID userId,
            @Valid @RequestBody TransactionRequest request) {
        verifyOwnership(authenticatedUserId, userId);
        String refId = (idempotencyKey != null && !idempotencyKey.isBlank()) ? idempotencyKey : request.referenceId();
        TransactionRequest effectiveRequest = new TransactionRequest(
                request.amount(), request.description(), request.counterpartyId(), refId);
        TransactionResponse response = walletService.deposit(userId, effectiveRequest);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{userId}/withdraw")
    public ResponseEntity<TransactionResponse> withdraw(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @PathVariable UUID userId,
            @Valid @RequestBody TransactionRequest request) {
        verifyOwnership(authenticatedUserId, userId);
        String refId = (idempotencyKey != null && !idempotencyKey.isBlank()) ? idempotencyKey : request.referenceId();
        TransactionRequest effectiveRequest = new TransactionRequest(
                request.amount(), request.description(), request.counterpartyId(), refId);
        TransactionResponse response = walletService.withdraw(userId, effectiveRequest);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/{userId}/transactions")
    public ResponseEntity<List<TransactionHistoryResponse>> getTransactions(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId) {
        verifyOwnership(authenticatedUserId, userId);
        List<TransactionHistoryResponse> response = walletService.getTransactionHistory(userId);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/{userId}/transactions/paged")
    public ResponseEntity<org.springframework.data.domain.Page<TransactionHistoryResponse>> getTransactionsPaged(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        verifyOwnership(authenticatedUserId, userId);
        int boundedSize = Math.min(Math.max(size, 1), 100);
        return ResponseEntity.ok(walletService.getTransactionHistoryPaged(
                userId, org.springframework.data.domain.PageRequest.of(Math.max(page, 0), boundedSize)));
    }

    @GetMapping("/{userId}/transactions/reference/{referenceId}")
    public ResponseEntity<TransactionHistoryResponse> getTransactionByReference(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId,
            @PathVariable String referenceId) {
        verifyOwnership(authenticatedUserId, userId);
        return walletService.findTransactionByReference(userId, referenceId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }
}
