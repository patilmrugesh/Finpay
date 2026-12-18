package com.finpay.payment_service.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@FeignClient(name = "wallet-service", url = "${services.wallet.url:http://localhost:8084}")
public interface WalletClient {

    @PostMapping("/api/wallet/{userId}/deposit")
    TransactionResponse deposit(
            @PathVariable("userId") UUID userId,
            @RequestBody TransactionRequest request,
            @RequestHeader("X-User-Id") UUID authenticatedUserId
    );

    @GetMapping("/api/wallet/{userId}/transactions/reference/{referenceId}")
    TransactionHistoryResponse findTransactionByReference(
            @PathVariable("userId") UUID userId,
            @PathVariable("referenceId") String referenceId,
            @RequestHeader("X-User-Id") UUID authenticatedUserId
    );

    record TransactionRequest(
            BigDecimal amount,
            UUID counterpartyId,
            String description,
            String referenceId
    ) {}

    record TransactionResponse(
            UUID transactionId,
            BigDecimal amount,
            String transactionType,
            BigDecimal newBalance,
            Instant timestamp
    ) {}

    record TransactionHistoryResponse(
            UUID id,
            String transactionType,
            BigDecimal amount,
            UUID counterpartyId,
            String description,
            String referenceId,
            Instant timestamp
    ) {}
}
