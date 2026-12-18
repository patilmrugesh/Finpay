package com.finpay.wallet_service;

import com.finpay.wallet_service.client.AuthIdentityClient;
import com.finpay.wallet_service.controller.WalletController;
import com.finpay.wallet_service.dto.*;
import com.finpay.wallet_service.exception.UnauthorizedWalletAccessException;
import com.finpay.wallet_service.model.Wallet;
import com.finpay.wallet_service.model.WalletTransaction;
import com.finpay.wallet_service.model.enums.TransactionType;
import com.finpay.wallet_service.repository.WalletRepository;
import com.finpay.wallet_service.repository.WalletTransactionRepository;
import com.finpay.wallet_service.service.WalletService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringBootTest
@Testcontainers
class WalletConversationAndIdentityTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    private WalletService walletService;

    @Autowired
    private WalletController walletController;

    @Autowired
    private WalletRepository walletRepository;

    @Autowired
    private WalletTransactionRepository transactionRepository;

    @MockitoBean
    private AuthIdentityClient authIdentityClient;

    @Test
    void transferByFinpayIdPersistsCounterpartySnapshotsAndConversationHistory() {
        UUID aliceId = UUID.randomUUID();
        UUID bobId = UUID.randomUUID();

        UserIdentityDto aliceIdentity = new UserIdentityDto(aliceId, "Alice Sharma", "alice@finpay");
        UserIdentityDto bobIdentity = new UserIdentityDto(bobId, "Bob Verma", "bob@finpay");

        when(authIdentityClient.resolveByFinpayId("bob@finpay")).thenReturn(bobIdentity);
        when(authIdentityClient.getByUserId(aliceId)).thenReturn(Optional.of(aliceIdentity));
        when(authIdentityClient.getByUserId(bobId)).thenReturn(Optional.of(bobIdentity));

        walletService.deposit(aliceId, new TransactionRequest(
                new BigDecimal("1000.00"), "Seed funds", null, "seed-" + aliceId));

        TransferResponse response = walletService.transferFunds(aliceId, new TransferRequest(
                null, "bob@finpay", new BigDecimal("250.50"), null, "Dinner split", "ref-" + UUID.randomUUID()));

        assertEquals("COMPLETED", response.status());
        assertEquals(bobId, response.recipientUserId());
        assertEquals("Bob Verma", response.recipientName());
        assertEquals("bob@finpay", response.recipientFinpayId());
        assertEquals("Dinner split", response.note());
        assertEquals(0, new BigDecimal("749.50").compareTo(walletService.getBalance(aliceId).balance()));
        assertEquals(0, new BigDecimal("250.50").compareTo(walletService.getBalance(bobId).balance()));

        // Bob sees Alice's name, FinPay ID, and payment note
        Page<TransactionHistoryResponse> bobConv = walletService.getConversationHistory(
                bobId, aliceId, PageRequest.of(0, 20));
        assertEquals(1, bobConv.getTotalElements());
        TransactionHistoryResponse bobTx = bobConv.getContent().get(0);
        assertEquals("TRANSFER_RECEIVED", bobTx.transactionType());
        assertEquals(aliceId, bobTx.counterpartyUserId());
        assertEquals("Alice Sharma", bobTx.counterpartyName());
        assertEquals("alice@finpay", bobTx.counterpartyFinpayId());
        assertEquals("Dinner split", bobTx.description());

        // Recent contacts for Bob shows Alice
        List<ContactSummaryResponse> bobContacts = walletService.getRecentContacts(bobId);
        assertEquals(1, bobContacts.size());
        assertEquals("alice@finpay", bobContacts.get(0).finpayId());

        // Unauthorized user cannot read Alice's conversation with Bob
        UUID eveId = UUID.randomUUID();
        assertThrows(UnauthorizedWalletAccessException.class, () ->
                walletController.getConversationHistory(eveId, aliceId, bobId, 0, 20));
    }

    @Test
    void legacyTransactionsWithoutIdentitySnapshotRenderGracefully() {
        UUID legacyUser = UUID.randomUUID();
        walletService.getBalance(legacyUser);
        Wallet wallet = walletRepository.findByUserId(legacyUser).orElseThrow();

        transactionRepository.saveAndFlush(WalletTransaction.builder()
                .walletId(wallet.getId())
                .transactionType(TransactionType.TRANSFER_RECEIVED)
                .amount(new BigDecimal("45.00"))
                .counterpartyId(UUID.randomUUID())
                .description("Legacy transfer")
                .referenceId("legacy-" + UUID.randomUUID())
                .build());

        Page<TransactionHistoryResponse> history = walletService.getTransactionHistoryPaged(
                legacyUser, PageRequest.of(0, 10));
        assertEquals(1, history.getTotalElements());
        TransactionHistoryResponse item = history.getContent().get(0);
        assertNull(item.counterpartyName());
        assertNull(item.counterpartyFinpayId());
        assertEquals("Legacy transfer", item.description());
        assertEquals("COMPLETED", item.status());
    }
}
