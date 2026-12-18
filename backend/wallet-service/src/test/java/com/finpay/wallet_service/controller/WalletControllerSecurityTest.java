package com.finpay.wallet_service.controller;

import com.finpay.wallet_service.exception.GlobalExceptionHandler;
import com.finpay.wallet_service.security.InternalGatewayFilter;
import com.finpay.wallet_service.service.WalletService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.UUID;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class WalletControllerSecurityTest {

    @Mock
    private WalletService walletService;

    @Mock
    private com.finpay.wallet_service.repository.OutboxEventRepository outboxEventRepository;

    @Mock
    private com.finpay.wallet_service.repository.WalletRepository walletRepository;

    @Mock
    private com.finpay.wallet_service.repository.WalletTransactionRepository transactionRepository;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        InternalGatewayFilter gatewayFilter = new InternalGatewayFilter();
        ReflectionTestUtils.setField(gatewayFilter, "expectedSecret", "test-secret");

        mockMvc = MockMvcBuilders.standaloneSetup(
                        new WalletController(walletService, outboxEventRepository, walletRepository, transactionRepository))
                .setControllerAdvice(new GlobalExceptionHandler())
                .addFilters(gatewayFilter)
                .build();
    }

    @Test
    void rejectsMismatchedUserIdWith403() throws Exception {
        UUID authenticatedUser = UUID.randomUUID();
        UUID otherUser = UUID.randomUUID();

        mockMvc.perform(get("/api/wallet/{userId}/balance", otherUser)
                        .header("X-Internal-Gateway-Token", "test-secret")
                        .header("X-User-Id", authenticatedUser.toString()))
                .andExpect(status().isForbidden());

        verifyNoInteractions(walletService);
    }

    @Test
    void rejectsMissingInternalGatewayTokenWith403() throws Exception {
        UUID userId = UUID.randomUUID();

        mockMvc.perform(get("/api/wallet/{userId}/balance", userId)
                        .header("X-User-Id", userId.toString()))
                .andExpect(status().isForbidden());

        verifyNoInteractions(walletService);
    }

    @Test
    void rejectsMissingUserIdHeaderWith400() throws Exception {
        UUID userId = UUID.randomUUID();

        mockMvc.perform(get("/api/wallet/{userId}/balance", userId)
                        .header("X-Internal-Gateway-Token", "test-secret"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(walletService);
    }
}
