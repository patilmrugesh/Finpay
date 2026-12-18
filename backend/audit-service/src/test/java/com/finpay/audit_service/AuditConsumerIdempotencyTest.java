package com.finpay.audit_service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.audit_service.consumer.AuditTransactionConsumer;
import com.finpay.audit_service.dto.TransactionCompletedEvent;
import com.finpay.audit_service.repository.AuditLogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest
@Testcontainers
@TestPropertySource(properties = {
        "spring.kafka.listener.auto-startup=false",
        "services.gateway.internal-token=test-internal-gateway-token"
})
class AuditConsumerIdempotencyTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    private AuditTransactionConsumer consumer;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeEach
    void clean() {
        auditLogRepository.deleteAll();
    }

    @Test
    void duplicateKafkaEventDelivery_persistsOnlyOneAuditRecord() throws Exception {
        UUID eventId = UUID.randomUUID();
        TransactionCompletedEvent event = TransactionCompletedEvent.builder()
                .eventId(eventId)
                .schemaVersion(1)
                .eventType("TRANSFER_COMPLETED")
                .senderUserId(UUID.randomUUID())
                .recipientUserId(UUID.randomUUID())
                .amount(new BigDecimal("125.50"))
                .currency("INR")
                .correlationId("corr-123")
                .timestamp(Instant.now())
                .build();

        String json = objectMapper.writeValueAsString(event);

        consumer.consumeAuditRecord(json);
        consumer.consumeAuditRecord(json); // Redelivered duplicate

        assertEquals(1, auditLogRepository.count());
    }
}
