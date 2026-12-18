package com.finpay.wallet_service.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record ContactSummaryResponse(
        UUID userId,
        String fullName,
        String finpayId,
        BigDecimal lastAmount,
        String lastTransactionType,
        String lastNote,
        Instant lastTimestamp
) {}
