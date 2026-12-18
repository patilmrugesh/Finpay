package com.finpay.wallet_service.repository;

import com.finpay.wallet_service.model.OutboxEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface OutboxEventRepository extends JpaRepository<OutboxEvent, UUID> {

    @Query(value = "SELECT * FROM outbox_events " +
                   "WHERE status = 'PENDING' AND next_attempt_at <= :now " +
                   "ORDER BY created_at ASC " +
                   "LIMIT :batchSize " +
                   "FOR UPDATE SKIP LOCKED", nativeQuery = true)
    List<OutboxEvent> findPendingBatchForUpdate(@Param("now") Instant now, @Param("batchSize") int batchSize);

    long countByStatus(String status);
}
