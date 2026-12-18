package com.finpay.audit_service.consumer;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.audit_service.dto.TransactionCompletedEvent;
import com.finpay.audit_service.model.AuditLog;
import com.finpay.audit_service.repository.AuditLogRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuditTransactionConsumer {

    private final AuditLogRepository auditLogRepository;
    private final ObjectMapper objectMapper;

    @KafkaListener(topics = "wallet-transactions", groupId = "audit-group")
    @Transactional
    public void consumeAuditRecord(String messagePayload) {
        TransactionCompletedEvent event;
        try {
            event = objectMapper.readValue(messagePayload, TransactionCompletedEvent.class);
        } catch (JsonProcessingException ex) {
            log.error("Malformed audit event payload: {}", ex.getMessage());
            throw new IllegalArgumentException("Malformed event JSON", ex);
        }

        if (event.getCorrelationId() != null) {
            MDC.put("correlationId", event.getCorrelationId());
        }

        try {
            if (auditLogRepository.existsByEventId(event.getEventId())) {
                log.info("Duplicate event [{}] ignored by audit service.", event.getEventId());
                return;
            }

            AuditLog logEntry = AuditLog.builder()
                    .eventId(event.getEventId())
                    .eventType(event.getEventType())
                    .actorUserId(event.getSenderUserId() != null ? event.getSenderUserId() : event.getRecipientUserId())
                    .counterpartyUserId(event.getRecipientUserId())
                    .amount(event.getAmount())
                    .currency(event.getCurrency())
                    .correlationId(event.getCorrelationId())
                    .recordedAt(Instant.now())
                    .build();

            auditLogRepository.saveAndFlush(logEntry);
            log.info("Successfully persisted immutable audit entry for event [{}]", event.getEventId());
        } catch (DataIntegrityViolationException dupEx) {
            log.info("Concurrent duplicate event [{}] ignored by audit service unique constraint.", event.getEventId());
        } finally {
            MDC.clear();
        }
    }
}
