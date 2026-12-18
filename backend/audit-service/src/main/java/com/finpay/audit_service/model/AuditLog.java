package com.finpay.audit_service.model;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "system_audit_logs", indexes = {
        @Index(name = "idx_audit_actor", columnList = "actorUserId"),
        @Index(name = "idx_audit_event_id", columnList = "eventId", unique = true)
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true)
    private UUID eventId;

    @Column(nullable = false)
    private String eventType;

    private UUID actorUserId;

    private UUID counterpartyUserId;

    @Column(precision = 19, scale = 4)
    private BigDecimal amount;

    private String currency;

    private String correlationId;

    @Column(nullable = false, updatable = false)
    private Instant recordedAt;
}