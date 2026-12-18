package com.finpay.notification_service.consumer;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.notification_service.dto.RealtimeNotificationDto;
import com.finpay.notification_service.dto.TransactionCompletedEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class TransactionNotificationConsumer {

    private static final String DEDUP_PREFIX = "notif:event:";
    private static final Duration DEDUP_TTL = Duration.ofDays(7);
    private static final String USER_QUEUE = "/queue/notifications";

    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;
    private final SimpMessagingTemplate messagingTemplate;

    @KafkaListener(topics = "wallet-transactions", groupId = "notification-group")
    public void consumeTransactionEvent(String messagePayload) {
        TransactionCompletedEvent event;
        try {
            event = objectMapper.readValue(messagePayload, TransactionCompletedEvent.class);
        } catch (JsonProcessingException ex) {
            log.error("Malformed notification event payload: {}", ex.getMessage());
            throw new IllegalArgumentException("Malformed event JSON", ex);
        }

        if (event.getCorrelationId() != null) {
            MDC.put("correlationId", event.getCorrelationId());
        }

        try {
            if (isDuplicate(event)) {
                log.info("Duplicate event [{}] ignored by notification service.", event.getEventId());
                return;
            }

            log.info("Processing notification for event [{}] (v{}) of type [{}]",
                    event.getEventId(), event.getSchemaVersion(), event.getEventType());

            RealtimeNotificationDto notification = new RealtimeNotificationDto(
                    event.getEventId(),
                    event.getEventType(),
                    event.getSenderUserId(),
                    event.getRecipientUserId(),
                    event.getAmount(),
                    event.getCurrency(),
                    event.getTimestamp()
            );

            switch (event.getEventType()) {
                case "TRANSFER_COMPLETED" -> {
                    log.info("[ALERT] Transfer: Sender [{}] transferred {} {} to Recipient [{}].",
                            event.getSenderUserId(), event.getAmount(), event.getCurrency(), event.getRecipientUserId());
                    pushToUser(event.getSenderUserId(), notification);
                    pushToUser(event.getRecipientUserId(), notification);
                }
                case "DEPOSIT_COMPLETED" -> {
                    log.info("[ALERT] Deposit: User [{}] received {} {}.",
                            event.getRecipientUserId(), event.getAmount(), event.getCurrency());
                    pushToUser(event.getRecipientUserId(), notification);
                }
                case "WITHDRAWAL_COMPLETED" -> {
                    log.info("[ALERT] Withdrawal: User [{}] withdrew {} {}.",
                            event.getSenderUserId(), event.getAmount(), event.getCurrency());
                    pushToUser(event.getSenderUserId(), notification);
                }
                default -> log.warn("Unrecognized transaction event: {}", event.getEventType());
            }
        } finally {
            MDC.clear();
        }
    }

    private void pushToUser(UUID userId, RealtimeNotificationDto payload) {
        if (userId == null) {
            return;
        }
        try {
            messagingTemplate.convertAndSendToUser(userId.toString(), USER_QUEUE, payload);
        } catch (Exception ex) {
            log.warn("Failed to push WebSocket notification to user {}: {}", userId, ex.getMessage());
        }
    }

    private boolean isDuplicate(TransactionCompletedEvent event) {
        if (event.getEventId() == null) {
            return false;
        }
        try {
            Boolean acquired = redisTemplate.opsForValue()
                    .setIfAbsent(DEDUP_PREFIX + event.getEventId(), "1", DEDUP_TTL);
            return Boolean.FALSE.equals(acquired);
        } catch (Exception ex) {
            log.warn("Redis deduplication unavailable for event [{}]; proceeding with delivery: {}",
                    event.getEventId(), ex.getMessage());
            return false;
        }
    }
}
