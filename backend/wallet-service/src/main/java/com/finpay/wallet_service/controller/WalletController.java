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

    private void verifyOwnership(UUID authenticatedUserId, UUID targetUserId) {
        if (!authenticatedUserId.equals(targetUserId)) {
            throw new UnauthorizedWalletAccessException("Access denied: you do not own this wallet.");
        }
    }

    @PostMapping("/{userId}/transfer")
    public ResponseEntity<TransferResponse> transferFunds(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId,
            @Valid @RequestBody TransferRequest request) {
        verifyOwnership(authenticatedUserId, userId);
        TransferResponse response = walletService.transferFunds(userId, request);
        return ResponseEntity.ok(response);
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
            @PathVariable UUID userId,
            @Valid @RequestBody TransactionRequest request) {
        verifyOwnership(authenticatedUserId, userId);
        TransactionResponse response = walletService.deposit(userId, request);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{userId}/withdraw")
    public ResponseEntity<TransactionResponse> withdraw(
            @RequestHeader("X-User-Id") UUID authenticatedUserId,
            @PathVariable UUID userId,
            @Valid @RequestBody TransactionRequest request) {
        verifyOwnership(authenticatedUserId, userId);
        TransactionResponse response = walletService.withdraw(userId, request);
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
}
