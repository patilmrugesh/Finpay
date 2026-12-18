package com.finpay.wallet_service.event;

import com.finpay.wallet_service.model.OutboxEvent;
import com.finpay.wallet_service.repository.OutboxEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

@Component
@RequiredArgsConstructor
@Slf4j
public class OutboxPublisher {

    private final OutboxEventRepository outboxEventRepository;
    private final KafkaTemplate<String, String> kafkaTemplate;

    @Value("${wallet.outbox.batch-size:200}")
    private int batchSize;

    @Value("${wallet.outbox.max-retries:10}")
    private int maxRetries;

    @Value("${wallet.outbox.send-timeout-seconds:5}")
    private long sendTimeoutSeconds;

    private record PendingSend(OutboxEvent event, CompletableFuture<SendResult<String, String>> future) {}

    @Scheduled(fixedDelayString = "${wallet.outbox.poll-interval-ms:500}")
    @Transactional
    public void publishPendingEvents() {
        Instant now = Instant.now();
        List<OutboxEvent> batch = outboxEventRepository.findPendingBatchForUpdate(now, batchSize);
        if (batch.isEmpty()) {
            return;
        }

        // Pipeline all Kafka sends in the batch concurrently, then await broker acks
        List<PendingSend> pendingSends = new ArrayList<>(batch.size());
        for (OutboxEvent event : batch) {
            try {
                CompletableFuture<SendResult<String, String>> future =
                        kafkaTemplate.send(event.getTopic(), event.getPartitionKey(), event.getPayload());
                pendingSends.add(new PendingSend(event, future));
            } catch (Exception ex) {
                markRetry(event, ex);
            }
        }

        for (PendingSend send : pendingSends) {
            try {
                send.future().get(sendTimeoutSeconds, TimeUnit.SECONDS);
                send.event().setStatus("PUBLISHED");
                send.event().setPublishedAt(Instant.now());
                send.event().setLastError(null);
            } catch (Exception ex) {
                markRetry(send.event(), ex);
            }
        }

        outboxEventRepository.saveAll(batch);
    }

    private void markRetry(OutboxEvent event, Exception ex) {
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
    }
}
