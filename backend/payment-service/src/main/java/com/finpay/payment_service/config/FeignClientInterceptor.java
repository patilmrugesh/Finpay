package com.finpay.payment_service.config;

import feign.RequestInterceptor;
import feign.RequestTemplate;
import org.slf4j.MDC;
import org.springframework.context.annotation.Configuration;

@Configuration
public class FeignClientInterceptor implements RequestInterceptor {

    private static final String CORRELATION_ID_HEADER = "X-Correlation-ID";
    private static final String MDC_KEY = "correlationId";
    private static final String INTERNAL_TOKEN_HEADER = "X-Internal-Gateway-Token";
    private static final String INTERNAL_TOKEN = "finpay-internal-secret-key-2026";

    @Override
    public void apply(RequestTemplate template) {
        String correlationId = MDC.get(MDC_KEY);
        if (correlationId != null) {
            template.header(CORRELATION_ID_HEADER, correlationId);
        }
        template.header(INTERNAL_TOKEN_HEADER, INTERNAL_TOKEN);
    }
}