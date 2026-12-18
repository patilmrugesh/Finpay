package com.finpay.wallet_service.event;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
@Builder
@AllArgsConstructor
@NoArgsConstructor
public class TransactionCompletedEvent {
    private UUID eventId;
    @Builder.Default
    private int schemaVersion = 1;
    private String eventType; // "TRANSFER_COMPLETED", "DEPOSIT_COMPLETED", "WITHDRAWAL_COMPLETED"
    private UUID senderUserId;
    private UUID recipientUserId;
    private BigDecimal amount;
    private String currency;
    private String correlationId;
    private Instant timestamp;
}