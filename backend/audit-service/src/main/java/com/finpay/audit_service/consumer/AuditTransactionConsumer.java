package com.finpay.audit_service.consumer;

import com.finpay.audit_service.dto.TransactionCompletedEvent;
import com.finpay.audit_service.model.AuditLog;
import com.finpay.audit_service.repository.AuditLogRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuditTransactionConsumer {

    private final AuditLogRepository auditLogRepository;

    @KafkaListener(topics = "wallet-transactions", groupId = "audit-group")
    @Transactional
    public void consumeAuditRecord(TransactionCompletedEvent event) {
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

            auditLogRepository.save(logEntry);
            log.info("Successfully persisted immutable audit entry for event [{}]", event.getEventId());

        } catch (Exception ex) {
            log.error("Failed to persist audit entry for event [{}]: {}", event.getEventId(), ex.getMessage(), ex);
            throw ex;
        } finally {
            MDC.clear();
        }
    }
}