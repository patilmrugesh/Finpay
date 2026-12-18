package com.finpay.notification_service.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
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
@JsonIgnoreProperties(ignoreUnknown = true)
public class TransactionCompletedEvent {
    private UUID eventId;
    @Builder.Default
    private int schemaVersion = 1;
    private String eventType;
    private UUID senderUserId;
    private UUID recipientUserId;
    private BigDecimal amount;
    private String currency;
    private String correlationId;
    private Instant timestamp;
}
