package com.finpay.payment_service.service;

import com.finpay.payment_service.client.WalletClient;
import com.finpay.payment_service.dto.PaymentRequest;
import com.finpay.payment_service.dto.PaymentResponse;
import com.finpay.payment_service.model.Payment;
import com.finpay.payment_service.model.PaymentStatus;
import com.finpay.payment_service.repository.PaymentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final WalletClient walletClient;

    // NO @Transactional here: network I/O won't hold the DB connection open
    public PaymentResponse processCharge(UUID userId, PaymentRequest request) {
        log.info("Initiating payment charge for userId: {}, amount: {}", userId, request.getAmount());

        // 1. Persist initial state in its own short-lived transaction
        Payment payment = recordInitialPayment(userId, request);

        try {
            // 2. Mock Gateway Authorization Simulation
            boolean gatewayApproved = simulateExternalGateway(request);

            if (!gatewayApproved) {
                return updatePaymentStatus(payment.getId(), PaymentStatus.FAILED, "Declined by issuing bank / mock gateway");
            }

            // 3. Outbound Feign Call (Network I/O) without holding DB lock
            walletClient.deposit(
                    userId,
                    new WalletClient.TransactionRequest(
                            request.getAmount(),
                            null,
                            "Top-up via " + request.getPaymentMethod(),
                            payment.getExternalTransactionReference()
                    ),
                    userId
            );

            // 4. Mark SUCCESS in its own short-lived transaction
            return updatePaymentStatus(payment.getId(), PaymentStatus.SUCCESS, null);

        } catch (Exception ex) {
            log.error("Payment orchestration failed for paymentId: {}", payment.getId(), ex);
            return updatePaymentStatus(payment.getId(), PaymentStatus.FAILED, "Wallet credit failed: " + ex.getMessage());
        }
    }

    @Transactional
    public Payment recordInitialPayment(UUID userId, PaymentRequest request) {
        Payment payment = Payment.builder()
                .userId(userId)
                .amount(request.getAmount())
                .currency(request.getCurrency() != null ? request.getCurrency() : "INR")
                .paymentMethod(request.getPaymentMethod())
                .status(PaymentStatus.INITIATED)
                .externalTransactionReference("MOCK-TXN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase())
                .build();
        return paymentRepository.save(payment);
    }

    @Transactional
    public PaymentResponse updatePaymentStatus(UUID paymentId, PaymentStatus status, String failureReason) {
        Payment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new IllegalStateException("Payment record not found: " + paymentId));
        payment.setStatus(status);
        payment.setFailureReason(failureReason);
        paymentRepository.save(payment);
        return mapToResponse(payment);
    }

    public List<PaymentResponse> getUserPayments(UUID userId) {
        return paymentRepository.findByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(this::mapToResponse)
                .toList();
    }

    private boolean simulateExternalGateway(PaymentRequest request) {
        return request.getAmount().remainder(new BigDecimal("1000")).compareTo(new BigDecimal("999.00")) != 0;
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