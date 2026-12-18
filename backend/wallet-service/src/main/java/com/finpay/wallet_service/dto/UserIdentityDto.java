package com.finpay.wallet_service.dto;

import java.util.UUID;

public record UserIdentityDto(
        UUID userId,
        String fullName,
        String finpayId
) {}
