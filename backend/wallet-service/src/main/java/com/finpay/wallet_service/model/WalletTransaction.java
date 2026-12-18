package com.finpay.wallet_service.model;

import com.finpay.wallet_service.model.enums.TransactionType;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "wallet_transactions",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_wallet_reference", columnNames = {"wallet_id", "reference_id"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WalletTransaction {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "wallet_id", nullable = false)
    private UUID walletId;

    @Enumerated(EnumType.STRING)
    @Column(name = "transaction_type", nullable = false, length = 20)
    private TransactionType transactionType;

    @Column(nullable = false, precision = 19, scale = 4)
    private BigDecimal amount;

    @Column(name = "counterparty_id")
    private UUID counterpartyId;

    @Column(name = "counterparty_user_id")
    private UUID counterpartyUserId;

    @Column(name = "counterparty_name", length = 255)
    private String counterpartyName;

    @Column(name = "counterparty_finpay_id", length = 64)
    private String counterpartyFinpayId;

    @Column(name = "description")
    private String description;

    @Column(name = "reference_id")
    private String referenceId;

    @Builder.Default
    @Column(name = "status", nullable = false, length = 20)
    private String status = "COMPLETED";

    @CreationTimestamp
    @Column(nullable = false, updatable = false)
    private Instant timestamp;
}
