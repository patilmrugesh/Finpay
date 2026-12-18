package com.finpay.wallet_service.repository;

import com.finpay.wallet_service.model.Wallet;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface WalletRepository extends JpaRepository<Wallet, UUID> {

    Optional<Wallet> findByUserId(UUID userId);

    // Acquires a SELECT ... FOR UPDATE database lock to prevent race conditions
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM Wallet w WHERE w.userId = :userId")
    Optional<Wallet> findByUserIdWithLock(@Param("userId") UUID userId);

    @Modifying
    @Query(value = "INSERT INTO wallets (id, user_id, balance, currency, status, version) " +
            "VALUES (:id, :userId, 0.0000, 'INR', 'ACTIVE', 0) " +
            "ON CONFLICT (user_id) DO NOTHING", nativeQuery = true)
    void insertDefaultWalletIfAbsent(@Param("id") UUID id, @Param("userId") UUID userId);
}