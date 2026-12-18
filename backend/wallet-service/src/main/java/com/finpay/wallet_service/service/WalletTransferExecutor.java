package com.finpay.wallet_service.service;

import com.finpay.wallet_service.dto.TransferResponse;
import com.finpay.wallet_service.dto.UserIdentityDto;
import com.finpay.wallet_service.event.TransactionCompletedEvent;
import com.finpay.wallet_service.exception.IdempotencyConflictException;
import com.finpay.wallet_service.exception.InsufficientFundsException;
import com.finpay.wallet_service.exception.WalletNotFoundException;
import com.finpay.wallet_service.model.Wallet;
import com.finpay.wallet_service.model.WalletTransaction;
import com.finpay.wallet_service.model.enums.TransactionType;
import com.finpay.wallet_service.model.enums.WalletStatus;
import com.finpay.wallet_service.repository.WalletRepository;
import com.finpay.wallet_service.repository.WalletTransactionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class WalletTransferExecutor {

    private final WalletRepository walletRepository;
    private final WalletTransactionRepository transactionRepository;
    private final OutboxService outboxService;

    @Transactional
    public TransferResponse executeLockedTransfer(
            UUID senderUserId,
            UUID recipientUserId,
            UserIdentityDto senderIdentity,
            UserIdentityDto recipientIdentity,
            boolean autoCreateRecipientWallet,
            BigDecimal amount,
            String note,
            String referenceId) {

        if (autoCreateRecipientWallet) {
            walletRepository.insertDefaultWalletIfAbsent(UUID.randomUUID(), recipientUserId);
        }

        UUID firstId = senderUserId.compareTo(recipientUserId) < 0 ? senderUserId : recipientUserId;
        UUID secondId = senderUserId.compareTo(recipientUserId) < 0 ? recipientUserId : senderUserId;

        Wallet firstWallet = walletRepository.findByUserIdWithLock(firstId)
                .orElseThrow(() -> new WalletNotFoundException("Wallet not found for userId: " + firstId));
        Wallet secondWallet = walletRepository.findByUserIdWithLock(secondId)
                .orElseThrow(() -> new WalletNotFoundException("Wallet not found for userId: " + secondId));

        Wallet senderWallet = senderUserId.equals(firstId) ? firstWallet : secondWallet;
        Wallet recipientWallet = senderUserId.equals(firstId) ? secondWallet : firstWallet;

        if (senderWallet.getStatus() != WalletStatus.ACTIVE) {
            throw new IllegalStateException("Wallet is not active: " + senderWallet.getStatus());
        }
        if (recipientWallet.getStatus() != WalletStatus.ACTIVE) {
            throw new IllegalStateException("Wallet is not active: " + recipientWallet.getStatus());
        }
        if (!senderWallet.getCurrency().equalsIgnoreCase(recipientWallet.getCurrency())) {
            throw new IllegalArgumentException("Currency mismatch between sender and recipient wallets");
        }

        String effectiveRefId = (referenceId != null && !referenceId.isBlank())
                ? referenceId
                : UUID.randomUUID().toString();

        var existingDebit = transactionRepository.findByWalletIdAndReferenceId(senderWallet.getId(), effectiveRefId);
        if (existingDebit.isPresent()) {
            WalletTransaction tx = existingDebit.get();
            if (tx.getTransactionType() != TransactionType.TRANSFER_SENT
                    || tx.getAmount().compareTo(amount) != 0
                    || !recipientWallet.getId().equals(tx.getCounterpartyId())) {
                throw new IdempotencyConflictException("Reference ID already used with different transfer parameters: " + effectiveRefId);
            }
            log.info("Duplicate transfer transaction ignored for referenceId: {}", effectiveRefId);
            return new TransferResponse(
                    tx.getId(),
                    senderUserId,
                    recipientUserId,
                    recipientIdentity != null ? recipientIdentity.fullName() : tx.getCounterpartyName(),
                    recipientIdentity != null ? recipientIdentity.finpayId() : tx.getCounterpartyFinpayId(),
                    tx.getAmount(),
                    senderWallet.getBalance(),
                    tx.getDescription(),
                    tx.getReferenceId(),
                    tx.getStatus(),
                    tx.getTimestamp()
            );
        }

        if (senderWallet.getBalance().compareTo(amount) < 0) {
            throw new InsufficientFundsException("Insufficient funds. Current balance: " + senderWallet.getBalance());
        }

        senderWallet.setBalance(senderWallet.getBalance().subtract(amount));
        recipientWallet.setBalance(recipientWallet.getBalance().add(amount));

        walletRepository.save(senderWallet);
        walletRepository.save(recipientWallet);

        String trimmedNote = (note != null && !note.isBlank()) ? note.trim() : null;
        if (trimmedNote != null && trimmedNote.length() > 240) {
            trimmedNote = trimmedNote.substring(0, 240);
        }

        WalletTransaction debitTx = WalletTransaction.builder()
                .walletId(senderWallet.getId())
                .transactionType(TransactionType.TRANSFER_SENT)
                .amount(amount)
                .counterpartyId(recipientWallet.getId())
                .counterpartyUserId(recipientUserId)
                .counterpartyName(recipientIdentity != null ? recipientIdentity.fullName() : null)
                .counterpartyFinpayId(recipientIdentity != null ? recipientIdentity.finpayId() : null)
                .description(trimmedNote != null ? trimmedNote : "Transfer Sent")
                .referenceId(effectiveRefId)
                .status("COMPLETED")
                .build();
        WalletTransaction savedDebit = transactionRepository.saveAndFlush(debitTx);

        WalletTransaction creditTx = WalletTransaction.builder()
                .walletId(recipientWallet.getId())
                .transactionType(TransactionType.TRANSFER_RECEIVED)
                .amount(amount)
                .counterpartyId(senderWallet.getId())
                .counterpartyUserId(senderUserId)
                .counterpartyName(senderIdentity != null ? senderIdentity.fullName() : null)
                .counterpartyFinpayId(senderIdentity != null ? senderIdentity.finpayId() : null)
                .description(trimmedNote != null ? trimmedNote : "Transfer Received")
                .referenceId(effectiveRefId)
                .status("COMPLETED")
                .build();
        transactionRepository.save(creditTx);

        outboxService.enqueue("WALLET", senderWallet.getId(), TransactionCompletedEvent.builder()
                .eventId(UUID.randomUUID())
                .schemaVersion(1)
                .eventType("TRANSFER_COMPLETED")
                .senderUserId(senderUserId)
                .recipientUserId(recipientUserId)
                .amount(amount)
                .currency(senderWallet.getCurrency())
                .correlationId(MDC.get("correlationId"))
                .timestamp(Instant.now())
                .build());

        return new TransferResponse(
                savedDebit.getId(),
                senderUserId,
                recipientUserId,
                recipientIdentity != null ? recipientIdentity.fullName() : null,
                recipientIdentity != null ? recipientIdentity.finpayId() : null,
                amount,
                senderWallet.getBalance(),
                savedDebit.getDescription(),
                savedDebit.getReferenceId(),
                savedDebit.getStatus(),
                savedDebit.getTimestamp()
        );
    }
}
