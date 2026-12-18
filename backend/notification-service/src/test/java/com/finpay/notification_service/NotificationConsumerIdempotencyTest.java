package com.finpay.notification_service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.notification_service.consumer.TransactionNotificationConsumer;
import com.finpay.notification_service.dto.TransactionCompletedEvent;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Testcontainers
class NotificationConsumerIdempotencyTest {

    @Container
    static GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
            .withExposedPorts(6379);

    @Test
    void duplicateKafkaEventDelivery_deduplicatesInRedis() throws Exception {
        LettuceConnectionFactory cf = new LettuceConnectionFactory(redis.getHost(), redis.getMappedPort(6379));
        cf.afterPropertiesSet();
        StringRedisTemplate template = new StringRedisTemplate(cf);
        ObjectMapper mapper = new ObjectMapper();
        mapper.findAndRegisterModules();

        TransactionNotificationConsumer consumer = new TransactionNotificationConsumer(mapper, template);
        UUID eventId = UUID.randomUUID();
        String json = mapper.writeValueAsString(TransactionCompletedEvent.builder()
                .eventId(eventId)
                .schemaVersion(1)
                .eventType("DEPOSIT_COMPLETED")
                .recipientUserId(UUID.randomUUID())
                .amount(new BigDecimal("50.00"))
                .currency("INR")
                .timestamp(Instant.now())
                .build());

        consumer.consumeTransactionEvent(json);
        consumer.consumeTransactionEvent(json);

        assertTrue(Boolean.TRUE.equals(template.hasKey("notif:event:" + eventId)));
        assertEquals("1", template.opsForValue().get("notif:event:" + eventId));
        cf.destroy();
    }
}
