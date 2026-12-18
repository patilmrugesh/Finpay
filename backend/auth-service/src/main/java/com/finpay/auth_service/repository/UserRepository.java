package com.finpay.auth_service.repository;

import com.finpay.auth_service.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepository extends JpaRepository<User, UUID> {
    Optional<User> findByEmail(String email);
    boolean existsByEmail(String email);
    Optional<User> findByFinpayIdIgnoreCase(String finpayId);
    boolean existsByFinpayIdIgnoreCase(String finpayId);
}