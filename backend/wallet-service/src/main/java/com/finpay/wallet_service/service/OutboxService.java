package com.finpay.wallet_service.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.wallet_service.event.TransactionCompletedEvent;
import com.finpay.wallet_service.model.OutboxEvent;
import com.finpay.wallet_service.repository.OutboxEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class OutboxService {

    public static final String TOPIC_WALLET_TRANSACTIONS = "wallet-transactions";

    private final OutboxEventRepository outboxEventRepository;
    private final ObjectMapper objectMapper;

    public void enqueue(String aggregateType, UUID aggregateId, TransactionCompletedEvent event) {
        try {
            Instant now = Instant.now();
            String payload = objectMapper.writeValueAsString(event);
            OutboxEvent outbox = OutboxEvent.builder()
                    .id(event.getEventId())
                    .aggregateType(aggregateType)
                    .aggregateId(aggregateId)
                    .eventType(event.getEventType())
                    .schemaVersion(event.getSchemaVersion())
                    .topic(TOPIC_WALLET_TRANSACTIONS)
                    .partitionKey(aggregateId.toString())
                    .payload(payload)
                    .status("PENDING")
                    .retryCount(0)
                    .createdAt(now)
                    .nextAttemptAt(now)
                    .build();
            outboxEventRepository.save(outbox);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize outbox event " + event.getEventId(), e);
        }
    }
}
