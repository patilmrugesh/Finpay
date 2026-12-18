package com.finpay.audit_service.repository;

import com.finpay.audit_service.model.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {
    boolean existsByEventId(UUID eventId);
}