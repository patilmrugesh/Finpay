package com.finpay.auth_service.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@AllArgsConstructor
@NoArgsConstructor
public class FinpayIdAvailabilityResponse {
    private String finpayId;
    private boolean available;
    private String reason;
}
