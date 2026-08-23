package com.finpay.payment_service.service;

import com.finpay.payment_service.client.WalletClient;
import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.Payment;
import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.repository.PaymentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final WalletClient walletClient;

    @Value("${services.gateway.internal-token:finpay-internal-secret-key-2026}")
    private String internalSecretToken;

    @Transactional
    public PaymentResponse processCharge(UUID userId, PaymentRequest request) {
        log.info("Initiating payment charge for userId: {}, amount: {}", userId, request.getAmount());

        // 1. Persist Initial Payment Intent
        Payment payment = Payment.builder()
                .userId(userId)
                .amount(request.getAmount())
                .currency(request.getCurrency() != null ? request.getCurrency() : "INR")
                .paymentMethod(request.getPaymentMethod())
                .status(PaymentStatus.INITIATED)
                .externalTransactionReference("MOCK-TXN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase())
                .build();

        payment = paymentRepository.save(payment);

        try {
            // 2. Mock Gateway Authorization Simulation
            boolean gatewayApproved = simulateExternalGateway(request);

            if (!gatewayApproved) {
                payment.setStatus(PaymentStatus.FAILED);
                payment.setFailureReason("Declined by issuing bank / mock gateway");
                paymentRepository.save(payment);
                return mapToResponse(payment);
            }

            // 3. Credit Balance in Wallet Service via OpenFeign
            walletClient.deposit(
                    userId,
                    new WalletClient.DepositRequest(
                            request.getAmount(),
                            "Top-up via " + request.getPaymentMethod() + " (" + payment.getExternalTransactionReference() + ")"
                    ),
                    internalSecretToken
            );

            // 4. Mark Payment as SUCCESS
            payment.setStatus(PaymentStatus.SUCCESS);
            paymentRepository.save(payment);
            log.info("Payment {} completed successfully. Wallet credited.", payment.getId());

        } catch (Exception ex) {
            log.error("Payment orchestration failed for paymentId: {}", payment.getId(), ex);
            payment.setStatus(PaymentStatus.FAILED);
            payment.setFailureReason("Wallet credit failed: " + ex.getMessage());
            paymentRepository.save(payment);
        }

        return mapToResponse(payment);
    }

    public List<PaymentResponse> getUserPayments(UUID userId) {
        return paymentRepository.findByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(this::mapToResponse)
                .toList();
    }

    private boolean simulateExternalGateway(PaymentRequest request) {
        // Mock gateway logic: amounts ending in 999.00 simulate test card failure
        return request.getAmount().remainder(new java.math.BigDecimal("1000")).compareTo(new java.math.BigDecimal("999.00")) != 0;
    }

    private PaymentResponse mapToResponse(Payment payment) {
        return PaymentResponse.builder()
                .paymentId(payment.getId())
                .userId(payment.getUserId())
                .amount(payment.getAmount())
                .currency(payment.getCurrency())
                .paymentMethod(payment.getPaymentMethod())
                .status(payment.getStatus())
                .externalTransactionReference(payment.getExternalTransactionReference())
                .failureReason(payment.getFailureReason())
                .timestamp(payment.getCreatedAt() != null ? payment.getCreatedAt() : LocalDateTime.now())
                .build();
    }
}