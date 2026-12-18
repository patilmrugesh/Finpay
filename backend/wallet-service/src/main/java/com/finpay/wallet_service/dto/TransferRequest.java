package com.finpay.wallet_service.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

public record TransferRequest(
        UUID recipientUserId,

        String recipientFinpayId,

        @NotNull(message = "Amount is required")
        @DecimalMin(value = "0.01", message = "Transfer amount must be greater than 0")
        BigDecimal amount,

        String description,

        String note,

        String referenceId
) {
    public TransferRequest(UUID recipientUserId, BigDecimal amount, String description, String referenceId) {
        this(recipientUserId, null, amount, description, description, referenceId);
    }
}