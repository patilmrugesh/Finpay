package com.finpay.wallet_service.repository;

import com.finpay.wallet_service.model.WalletTransaction;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface WalletTransactionRepository extends JpaRepository<WalletTransaction, UUID> {
    List<WalletTransaction> findByWalletIdOrderByTimestampDesc(UUID walletId);
    Page<WalletTransaction> findByWalletIdOrderByTimestampDesc(UUID walletId, Pageable pageable);
    Page<WalletTransaction> findByWalletIdAndCounterpartyUserIdOrderByTimestampDesc(UUID walletId, UUID counterpartyUserId, Pageable pageable);
    Optional<WalletTransaction> findByWalletIdAndReferenceId(UUID walletId, String referenceId);
}