package com.finpay.notification_service.dto;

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
    private String eventType;
    private UUID senderUserId;
    private UUID recipientUserId;
    private BigDecimal amount;
    private String currency;
    private String correlationId;
    private Instant timestamp;
}