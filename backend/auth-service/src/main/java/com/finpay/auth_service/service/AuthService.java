package com.finpay.auth_service.service;

import com.finpay.auth_service.dto.AuthResponse;
import com.finpay.auth_service.dto.LoginRequest;
import com.finpay.auth_service.dto.RegisterRequest;
import com.finpay.auth_service.entity.Role;
import com.finpay.auth_service.entity.User;
import com.finpay.auth_service.exception.UserAlreadyExistsException;
import com.finpay.auth_service.repository.UserRepository;
import com.finpay.auth_service.security.JwtService;
import com.finpay.auth_service.util.FinpayIdValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.Locale;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;

    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new UserAlreadyExistsException("Email is already registered: " + normalizedEmail);
        }

        String finpayId;
        if (request.getFinpayId() != null && !request.getFinpayId().isBlank()) {
            finpayId = FinpayIdValidator.validateAndNormalize(request.getFinpayId());
            if (userRepository.existsByFinpayIdIgnoreCase(finpayId)) {
                throw new UserAlreadyExistsException("FinPay ID is already taken: " + finpayId);
            }
        } else {
            finpayId = FinpayIdValidator.generateFallbackFromEmail(normalizedEmail);
            while (userRepository.existsByFinpayIdIgnoreCase(finpayId)) {
                finpayId = FinpayIdValidator.generateFallbackFromEmail(normalizedEmail);
            }
        }

        User user = User.builder()
                .fullName(request.getFullName().trim())
                .email(normalizedEmail)
                .finpayId(finpayId)
                .password(passwordEncoder.encode(request.getPassword()))
                .role(Role.ROLE_USER)
                .build();

        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (DataIntegrityViolationException ex) {
            throw new UserAlreadyExistsException("Email or FinPay ID is already registered");
        }

        String token = jwtService.generateToken(savedUser.getId(), savedUser.getEmail(), savedUser.getRole().name());

        return AuthResponse.builder()
                .token(token)
                .userId(savedUser.getId())
                .email(savedUser.getEmail())
                .fullName(savedUser.getFullName())
                .finpayId(savedUser.getFinpayId())
                .role(savedUser.getRole().name())
                .build();
    }

    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase(Locale.ROOT);
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(
                        normalizedEmail,
                        request.getPassword()
                )
        );

        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));

        String token = jwtService.generateToken(user.getId(), user.getEmail(), user.getRole().name());

        return AuthResponse.builder()
                .token(token)
                .userId(user.getId())
                .email(user.getEmail())
                .fullName(user.getFullName())
                .finpayId(user.getFinpayId())
                .role(user.getRole().name())
                .build();
    }
}