package com.finpay.notification_service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.notification_service.consumer.TransactionNotificationConsumer;
import com.finpay.notification_service.dto.TransactionCompletedEvent;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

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

        SimpMessagingTemplate messagingTemplate = mock(SimpMessagingTemplate.class);
        TransactionNotificationConsumer consumer = new TransactionNotificationConsumer(mapper, template, messagingTemplate);
        UUID eventId = UUID.randomUUID();
        UUID recipientId = UUID.randomUUID();
        String json = mapper.writeValueAsString(TransactionCompletedEvent.builder()
                .eventId(eventId)
                .schemaVersion(1)
                .eventType("DEPOSIT_COMPLETED")
                .recipientUserId(recipientId)
                .amount(new BigDecimal("50.00"))
                .currency("INR")
                .timestamp(Instant.now())
                .build());

        consumer.consumeTransactionEvent(json);
        consumer.consumeTransactionEvent(json);

        verify(messagingTemplate, times(1))
                .convertAndSendToUser(eq(recipientId.toString()), eq("/queue/notifications"), any());
        assertTrue(Boolean.TRUE.equals(template.hasKey("notif:event:" + eventId)));
        assertEquals("1", template.opsForValue().get("notif:event:" + eventId));
        cf.destroy();
    }
}
