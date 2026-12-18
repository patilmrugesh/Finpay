package com.finpay.payment_service.health;

import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.repository.PaymentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

import java.util.List;

@Component("reconciliation")
@RequiredArgsConstructor
public class ReconciliationHealthIndicator implements HealthIndicator {

    private final PaymentRepository paymentRepository;

    @Override
    public Health health() {
        long pending = paymentRepository.findByStatusIn(List.of(PaymentStatus.PENDING_RECONCILIATION)).size();
        return Health.up()
                .withDetail("pendingReconciliationPayments", pending)
                .build();
    }
}
