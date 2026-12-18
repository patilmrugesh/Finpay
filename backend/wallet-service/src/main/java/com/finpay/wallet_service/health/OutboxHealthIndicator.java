package com.finpay.wallet_service.health;

import com.finpay.wallet_service.repository.OutboxEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

@Component("outbox")
@RequiredArgsConstructor
public class OutboxHealthIndicator implements HealthIndicator {

    private final OutboxEventRepository outboxEventRepository;

    @Override
    public Health health() {
        long pending = outboxEventRepository.countByStatus("PENDING");
        long failed = outboxEventRepository.countByStatus("FAILED");
        Health.Builder builder = (failed > 0) ? Health.status("DEGRADED") : Health.up();
        return builder
                .withDetail("pendingEvents", pending)
                .withDetail("failedEvents", failed)
                .build();
    }
}
