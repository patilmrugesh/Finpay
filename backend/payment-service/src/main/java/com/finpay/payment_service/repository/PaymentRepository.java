package com.finpay.payment_service.repository;

import com.finpay.payment_service.model.Payment;
import com.finpay.payment_service.model.PaymentStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface PaymentRepository extends JpaRepository<Payment, UUID> {
    List<Payment> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Page<Payment> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);
    List<Payment> findByStatusIn(Collection<PaymentStatus> statuses);
    List<Payment> findByStatusInAndUpdatedAtBefore(Collection<PaymentStatus> statuses, LocalDateTime cutoff);
}