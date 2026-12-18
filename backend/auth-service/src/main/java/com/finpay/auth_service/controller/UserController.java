package com.finpay.auth_service.controller;

import com.finpay.auth_service.dto.AuthResponse;
import com.finpay.auth_service.dto.FinpayIdAvailabilityResponse;
import com.finpay.auth_service.dto.PublicUserResponse;
import com.finpay.auth_service.entity.User;
import com.finpay.auth_service.repository.UserRepository;
import com.finpay.auth_service.util.FinpayIdValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.NoSuchElementException;
import java.util.UUID;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final UserRepository userRepository;

    @GetMapping("/availability")
    public ResponseEntity<FinpayIdAvailabilityResponse> checkAvailability(@RequestParam String finpayId) {
        try {
            String normalized = FinpayIdValidator.validateAndNormalize(finpayId);
            boolean taken = userRepository.existsByFinpayIdIgnoreCase(normalized);
            return ResponseEntity.ok(FinpayIdAvailabilityResponse.builder()
                    .finpayId(normalized)
                    .available(!taken)
                    .reason(taken ? "This FinPay ID is already taken" : null)
                    .build());
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.ok(FinpayIdAvailabilityResponse.builder()
                    .finpayId(finpayId)
                    .available(false)
                    .reason(ex.getMessage())
                    .build());
        }
    }

    @GetMapping("/lookup")
    public ResponseEntity<PublicUserResponse> lookupByFinpayId(
            @RequestParam String finpayId,
            @RequestHeader(value = "X-User-Id", required = false) String requesterId) {
        if (requesterId == null || requesterId.isBlank()) {
            return ResponseEntity.status(401).build();
        }
        String normalized = FinpayIdValidator.validateAndNormalize(finpayId);
        User user = userRepository.findByFinpayIdIgnoreCase(normalized)
                .orElseThrow(() -> new NoSuchElementException("No FinPay user found for " + normalized));

        return ResponseEntity.ok(PublicUserResponse.builder()
                .userId(user.getId())
                .fullName(user.getFullName())
                .finpayId(user.getFinpayId())
                .build());
    }

    @GetMapping("/me")
    public ResponseEntity<AuthResponse> getCurrentUser(
            @RequestHeader(value = "X-User-Id", required = false) String requesterId) {
        if (requesterId == null || requesterId.isBlank()) {
            return ResponseEntity.status(401).build();
        }
        UUID userId = UUID.fromString(requesterId);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("User not found"));

        return ResponseEntity.ok(AuthResponse.builder()
                .userId(user.getId())
                .email(user.getEmail())
                .fullName(user.getFullName())
                .finpayId(user.getFinpayId())
                .role(user.getRole().name())
                .build());
    }

    @GetMapping("/internal/resolve")
    public ResponseEntity<PublicUserResponse> internalResolveByFinpayId(@RequestParam String finpayId) {
        String normalized = FinpayIdValidator.validateAndNormalize(finpayId);
        User user = userRepository.findByFinpayIdIgnoreCase(normalized)
                .orElseThrow(() -> new NoSuchElementException("No FinPay user found for " + normalized));

        return ResponseEntity.ok(PublicUserResponse.builder()
                .userId(user.getId())
                .fullName(user.getFullName())
                .finpayId(user.getFinpayId())
                .build());
    }

    @GetMapping("/internal/by-id/{userId}")
    public ResponseEntity<PublicUserResponse> internalGetById(@PathVariable UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("User not found"));

        return ResponseEntity.ok(PublicUserResponse.builder()
                .userId(user.getId())
                .fullName(user.getFullName())
                .finpayId(user.getFinpayId())
                .build());
    }
}
