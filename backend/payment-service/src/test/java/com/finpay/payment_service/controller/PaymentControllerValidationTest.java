package com.finpay.payment_service.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finpay.payment_service.exception.GlobalExceptionHandler;
import com.finpay.payment_service.filter.InternalGatewayFilter;
import com.finpay.payment_service.service.IdempotencyService;
import com.finpay.payment_service.service.PaymentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.UUID;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class PaymentControllerValidationTest {

    @Mock
    private PaymentService paymentService;

    @Mock
    private IdempotencyService idempotencyService;

    @Mock
    private com.finpay.payment_service.repository.PaymentRepository paymentRepository;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        InternalGatewayFilter gatewayFilter = new InternalGatewayFilter();
        ReflectionTestUtils.setField(gatewayFilter, "internalGatewaySecret", "test-secret");

        mockMvc = MockMvcBuilders.standaloneSetup(
                        new PaymentController(paymentService, idempotencyService, new ObjectMapper(), paymentRepository))
                .setControllerAdvice(new GlobalExceptionHandler())
                .addFilters(gatewayFilter)
                .build();
    }

    @Test
    void rejectsNegativeAmountWith400() throws Exception {
        mockMvc.perform(post("/api/payments/charge")
                        .header("X-Internal-Gateway-Token", "test-secret")
                        .header("X-User-Id", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"amount": -5.00, "currency": "INR", "paymentMethod": "UPI"}
                                """))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(paymentService);
    }

    @Test
    void rejectsDirectRequestWithoutGatewayTokenWith403() throws Exception {
        mockMvc.perform(post("/api/payments/charge")
                        .header("X-User-Id", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"amount": 100.00, "currency": "INR", "paymentMethod": "UPI"}
                                """))
                .andExpect(status().isForbidden());

        verifyNoInteractions(paymentService);
    }
}
