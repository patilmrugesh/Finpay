package com.finpay.wallet_service.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record TransferResponse(
        UUID transactionId,
        UUID senderUserId,
        UUID recipientUserId,
        String recipientName,
        String recipientFinpayId,
        BigDecimal amount,
        BigDecimal senderRemainingBalance,
        String note,
        String referenceId,
        String status,
        Instant timestamp
) {}