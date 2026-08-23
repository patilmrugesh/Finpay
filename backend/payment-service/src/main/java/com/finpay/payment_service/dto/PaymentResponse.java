package com.finpay.payment_service.dto;

import com.finpay.payment_service.model.PaymentMethod;
import com.finpay.payment_service.model.PaymentStatus;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

@Data
@Builder
public class PaymentResponse {
    private UUID paymentId;
    private UUID userId;
    private BigDecimal amount;
    private String currency;
    private PaymentMethod paymentMethod;
    private PaymentStatus status;
    private String externalTransactionReference;
    private String failureReason;
    private LocalDateTime timestamp;
}