package com.finpay.payment_service.model;

public enum PaymentStatus {
    INITIATED,
    PROCESSING,
    PENDING_RECONCILIATION,
    SUCCESS,
    FAILED
}
