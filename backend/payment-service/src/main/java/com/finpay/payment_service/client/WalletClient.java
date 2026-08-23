package com.finpay.payment_service.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.math.BigDecimal;
import java.util.UUID;

@FeignClient(name = "wallet-service", url = "${services.wallet-service.url}")
public interface WalletClient {

    record DepositRequest(BigDecimal amount, String description) {}
    record DepositResponse(UUID transactionId, UUID userId, BigDecimal balance, String status) {}

    @PostMapping("/api/wallet/{userId}/deposit")
    DepositResponse deposit(
            @PathVariable("userId") UUID userId,
            @RequestBody DepositRequest request,
            @RequestHeader("X-Internal-Gateway-Token") String internalToken
    );
}