package com.finpay.payment_service.repository;

import com.finpay.payment_service.model.IdempotencyRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface IdempotencyRecordRepository extends JpaRepository<IdempotencyRecord, UUID> {

    Optional<IdempotencyRecord> findByUserIdAndOperationAndIdempotencyKey(
            UUID userId, String operation, String idempotencyKey);

    Optional<IdempotencyRecord> findByPaymentId(UUID paymentId);

    @Modifying
    @Query("UPDATE IdempotencyRecord r SET r.updatedAt = :now " +
           "WHERE r.id = :id AND r.status = 'IN_PROGRESS' AND r.updatedAt < :cutoff")
    int claimStaleInProgress(
            @Param("id") UUID id,
            @Param("cutoff") LocalDateTime cutoff,
            @Param("now") LocalDateTime now);
}
