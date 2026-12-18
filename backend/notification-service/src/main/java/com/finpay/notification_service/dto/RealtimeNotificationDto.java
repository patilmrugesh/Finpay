package com.finpay.notification_service.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record RealtimeNotificationDto(
        UUID eventId,
        String eventType,
        UUID senderUserId,
        UUID recipientUserId,
        BigDecimal amount,
        String currency,
        Instant timestamp
) {}
