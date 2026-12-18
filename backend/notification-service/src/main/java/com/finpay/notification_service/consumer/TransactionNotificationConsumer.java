package com.finpay.notification_service.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.finpay.notification_service.dto.TransactionCompletedEvent;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;

@Service
@Slf4j
public class TransactionNotificationConsumer {

    private final ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

    @KafkaListener(topics = "wallet-transactions", groupId = "notification-group")
    public void consumeTransactionEvent(String messagePayload) {
        try {
            TransactionCompletedEvent event = objectMapper.readValue(messagePayload, TransactionCompletedEvent.class);

            if (event.getCorrelationId() != null) {
                MDC.put("correlationId", event.getCorrelationId());
            }

            log.info("Processing notification for event [{}] of type [{}]", event.getEventId(), event.getEventType());

            switch (event.getEventType()) {
                case "TRANSFER_COMPLETED" -> log.info("[ALERT] Transfer: Sender [{}] transferred {} {} to Recipient [{}].",
                        event.getSenderUserId(), event.getAmount(), event.getCurrency(), event.getRecipientUserId());
                case "DEPOSIT_COMPLETED" -> log.info("[ALERT] Deposit: User [{}] received {} {}.",
                        event.getRecipientUserId(), event.getAmount(), event.getCurrency());
                case "WITHDRAWAL_COMPLETED" -> log.info("[ALERT] Withdrawal: User [{}] withdrew {} {}.",
                        event.getSenderUserId(), event.getAmount(), event.getCurrency());
                default -> log.warn("Unrecognized transaction event: {}", event.getEventType());
            }
        } catch (Exception ex) {
            log.error("Failed to parse and process notification event payload: {}", ex.getMessage(), ex);
        } finally {
            MDC.clear();
        }
    }
}