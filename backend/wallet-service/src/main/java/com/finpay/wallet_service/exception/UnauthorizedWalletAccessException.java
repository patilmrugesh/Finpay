package com.finpay.wallet_service.exception;

public class UnauthorizedWalletAccessException extends RuntimeException {
    public UnauthorizedWalletAccessException(String message) {
        super(message);
    }
}
