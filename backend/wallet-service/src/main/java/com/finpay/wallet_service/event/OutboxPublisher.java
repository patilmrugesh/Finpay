package com.finpay.wallet_service.event;

import com.finpay.wallet_service.model.OutboxEvent;
import com.finpay.wallet_service.repository.OutboxEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Component
@RequiredArgsConstructor
@Slf4j
public class OutboxPublisher {

    private final OutboxEventRepository outboxEventRepository;
    private final KafkaTemplate<String, String> kafkaTemplate;

    @Value("${wallet.outbox.batch-size:50}")
    private int batchSize;

    @Value("${wallet.outbox.max-retries:10}")
    private int maxRetries;

    @Value("${wallet.outbox.send-timeout-seconds:5}")
    private long sendTimeoutSeconds;

    @Scheduled(fixedDelayString = "${wallet.outbox.poll-interval-ms:2000}")
    @Transactional
    public void publishPendingEvents() {
        Instant now = Instant.now();
        List<OutboxEvent> batch = outboxEventRepository.findPendingBatchForUpdate(now, batchSize);
        for (OutboxEvent event : batch) {
            try {
                kafkaTemplate.send(event.getTopic(), event.getPartitionKey(), event.getPayload())
                        .get(sendTimeoutSeconds, TimeUnit.SECONDS);
                event.setStatus("PUBLISHED");
                event.setPublishedAt(Instant.now());
                event.setLastError(null);
                outboxEventRepository.save(event);
            } catch (Exception ex) {
                int nextRetry = event.getRetryCount() + 1;
                event.setRetryCount(nextRetry);
                event.setLastError(ex.getMessage());
                if (nextRetry >= maxRetries) {
                    event.setStatus("FAILED");
                    log.error("Outbox event {} exhausted {} retries; marked FAILED", event.getId(), maxRetries, ex);
                } else {
                    long backoffSeconds = Math.min(60L, 1L << Math.min(nextRetry, 6));
                    event.setNextAttemptAt(Instant.now().plusSeconds(backoffSeconds));
                    log.warn("Outbox publish failed for event {} (retry {}): {}. Next attempt in {}s.",
                            event.getId(), nextRetry, ex.getMessage(), backoffSeconds);
                }
                outboxEventRepository.save(event);
            }
        }
    }
}
