package com.finpay.wallet_service.service;

import com.finpay.wallet_service.dto.*;
import com.finpay.wallet_service.event.TransactionCompletedEvent;
import com.finpay.wallet_service.exception.IdempotencyConflictException;
import com.finpay.wallet_service.exception.InsufficientFundsException;
import com.finpay.wallet_service.exception.WalletAlreadyExistsException;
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
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class WalletService {

    private final OutboxService outboxService;
    private final WalletRepository walletRepository;
    private final WalletTransactionRepository transactionRepository;

    @Transactional
    public WalletResponse createWallet(WalletCreateRequest request) {
        if (walletRepository.findByUserId(request.userId()).isPresent()) {
            throw new WalletAlreadyExistsException("Wallet already exists for user: " + request.userId());
        }

        Wallet wallet = Wallet.builder()
                .userId(request.userId())
                .balance(BigDecimal.ZERO)
                .currency("INR")
                .status(WalletStatus.ACTIVE)
                .build();

        Wallet savedWallet = walletRepository.save(wallet);
        log.info("Wallet created with ID: {}", savedWallet.getId());

        return mapToResponse(savedWallet);
    }

    private Wallet getOrCreateWalletByUserId(UUID userId) {
        return walletRepository.findByUserId(userId)
                .orElseGet(() -> {
                    log.info("No wallet found for user {}. Auto-initializing default wallet.", userId);
                    walletRepository.insertDefaultWalletIfAbsent(UUID.randomUUID(), userId);
                    return walletRepository.findByUserId(userId)
                            .orElseThrow(() -> new WalletNotFoundException("Failed to initialize wallet for userId: " + userId));
                });
    }

    private Wallet getLockedWallet(UUID userId) {
        return walletRepository.findByUserIdWithLock(userId)
                .orElseThrow(() -> new WalletNotFoundException("Wallet not found for userId: " + userId));
    }

    @Transactional
    public BalanceResponse getBalance(UUID userId) {
        Wallet wallet = getOrCreateWalletByUserId(userId);
        return new BalanceResponse(wallet.getBalance(), wallet.getCurrency());
    }

    private void requirePositiveAmount(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Transaction amount must be greater than zero");
        }
    }

    private void requireActiveWallet(Wallet wallet) {
        if (wallet.getStatus() != WalletStatus.ACTIVE) {
            throw new IllegalStateException("Wallet is not active: " + wallet.getStatus());
        }
    }

    @Transactional
    public TransactionResponse deposit(UUID userId, TransactionRequest request) {
        requirePositiveAmount(request.amount());
        Wallet wallet = walletRepository.findByUserIdWithLock(userId)
                .orElseGet(() -> {
                    walletRepository.insertDefaultWalletIfAbsent(UUID.randomUUID(), userId);
                    return getLockedWallet(userId);
                });
        requireActiveWallet(wallet);

        if (request.referenceId() != null && !request.referenceId().isBlank()) {
            var existingTx = transactionRepository.findByWalletIdAndReferenceId(wallet.getId(), request.referenceId());
            if (existingTx.isPresent()) {
                WalletTransaction tx = existingTx.get();
                if (tx.getTransactionType() != TransactionType.DEPOSIT || tx.getAmount().compareTo(request.amount()) != 0) {
                    throw new IdempotencyConflictException("Reference ID already used with different deposit parameters: " + request.referenceId());
                }
                log.info("Duplicate deposit transaction ignored for referenceId: {}", request.referenceId());
                return new TransactionResponse(
                        tx.getId(),
                        tx.getAmount(),
                        tx.getTransactionType().name(),
                        wallet.getBalance(),
                        tx.getTimestamp()
                );
            }
        }

        wallet.setBalance(wallet.getBalance().add(request.amount()));
        Wallet savedWallet = walletRepository.save(wallet);

        WalletTransaction transaction = WalletTransaction.builder()
                .walletId(wallet.getId())
                .transactionType(TransactionType.DEPOSIT)
                .amount(request.amount())
                .counterpartyId(request.counterpartyId())
                .description(request.description())
                .referenceId(request.referenceId())
                .build();

        WalletTransaction savedTransaction = transactionRepository.saveAndFlush(transaction);

        outboxService.enqueue("WALLET", wallet.getId(), TransactionCompletedEvent.builder()
                .eventId(UUID.randomUUID())
                .schemaVersion(1)
                .eventType("DEPOSIT_COMPLETED")
                .senderUserId(null)
                .recipientUserId(userId)
                .amount(request.amount())
                .currency(wallet.getCurrency())
                .correlationId(MDC.get("correlationId"))
                .timestamp(Instant.now())
                .build());

        return new TransactionResponse(
                savedTransaction.getId(),
                savedTransaction.getAmount(),
                savedTransaction.getTransactionType().name(),
                savedWallet.getBalance(),
                savedTransaction.getTimestamp()
        );
    }

    @Transactional
    public TransactionResponse withdraw(UUID userId, TransactionRequest request) {
        requirePositiveAmount(request.amount());
        Wallet wallet = getLockedWallet(userId);
        requireActiveWallet(wallet);

        if (request.referenceId() != null && !request.referenceId().isBlank()) {
            var existingTx = transactionRepository.findByWalletIdAndReferenceId(wallet.getId(), request.referenceId());
            if (existingTx.isPresent()) {
                WalletTransaction tx = existingTx.get();
                if (tx.getTransactionType() != TransactionType.WITHDRAWAL || tx.getAmount().compareTo(request.amount()) != 0) {
                    throw new IdempotencyConflictException("Reference ID already used with different withdrawal parameters: " + request.referenceId());
                }
                log.info("Duplicate withdrawal transaction ignored for referenceId: {}", request.referenceId());
                return new TransactionResponse(
                        tx.getId(),
                        tx.getAmount(),
                        tx.getTransactionType().name(),
                        wallet.getBalance(),
                        tx.getTimestamp()
                );
            }
        }

        if (wallet.getBalance().compareTo(request.amount()) < 0) {
            throw new InsufficientFundsException("Insufficient funds. Available: " + wallet.getBalance());
        }

        wallet.setBalance(wallet.getBalance().subtract(request.amount()));
        Wallet savedWallet = walletRepository.save(wallet);

        WalletTransaction transaction = WalletTransaction.builder()
                .walletId(wallet.getId())
                .transactionType(TransactionType.WITHDRAWAL)
                .amount(request.amount())
                .counterpartyId(request.counterpartyId())
                .description(request.description())
                .referenceId(request.referenceId())
                .build();

        WalletTransaction savedTransaction = transactionRepository.saveAndFlush(transaction);

        outboxService.enqueue("WALLET", wallet.getId(), TransactionCompletedEvent.builder()
                .eventId(UUID.randomUUID())
                .schemaVersion(1)
                .eventType("WITHDRAWAL_COMPLETED")
                .senderUserId(userId)
                .recipientUserId(null)
                .amount(request.amount())
                .currency(wallet.getCurrency())
                .correlationId(MDC.get("correlationId"))
                .timestamp(Instant.now())
                .build());

        return new TransactionResponse(
                savedTransaction.getId(),
                savedTransaction.getAmount(),
                savedTransaction.getTransactionType().name(),
                savedWallet.getBalance(),
                savedTransaction.getTimestamp()
        );
    }

    @Transactional
    public TransferResponse transferFunds(UUID senderUserId, TransferRequest request) {
        requirePositiveAmount(request.amount());
        if (senderUserId.equals(request.recipientUserId())) {
            throw new IllegalArgumentException("Cannot transfer funds to your own wallet");
        }

        UUID firstId = senderUserId.compareTo(request.recipientUserId()) < 0 ? senderUserId : request.recipientUserId();
        UUID secondId = senderUserId.compareTo(request.recipientUserId()) < 0 ? request.recipientUserId() : senderUserId;

        Wallet firstWallet = getLockedWallet(firstId);
        Wallet secondWallet = getLockedWallet(secondId);

        Wallet senderWallet = senderUserId.equals(firstId) ? firstWallet : secondWallet;
        Wallet recipientWallet = senderUserId.equals(firstId) ? secondWallet : firstWallet;

        requireActiveWallet(senderWallet);
        requireActiveWallet(recipientWallet);

        if (!senderWallet.getCurrency().equalsIgnoreCase(recipientWallet.getCurrency())) {
            throw new IllegalArgumentException("Currency mismatch between sender and recipient wallets");
        }

        String effectiveRefId = (request.referenceId() != null && !request.referenceId().isBlank())
                ? request.referenceId()
                : UUID.randomUUID().toString();

        var existingDebit = transactionRepository.findByWalletIdAndReferenceId(senderWallet.getId(), effectiveRefId);
        if (existingDebit.isPresent()) {
            WalletTransaction tx = existingDebit.get();
            if (tx.getTransactionType() != TransactionType.TRANSFER_SENT
                    || tx.getAmount().compareTo(request.amount()) != 0
                    || !recipientWallet.getId().equals(tx.getCounterpartyId())) {
                throw new IdempotencyConflictException("Reference ID already used with different transfer parameters: " + effectiveRefId);
            }
            log.info("Duplicate transfer transaction ignored for referenceId: {}", effectiveRefId);
            return new TransferResponse(
                    tx.getId(),
                    senderUserId,
                    request.recipientUserId(),
                    tx.getAmount(),
                    senderWallet.getBalance(),
                    "COMPLETED",
                    tx.getTimestamp()
            );
        }

        if (senderWallet.getBalance().compareTo(request.amount()) < 0) {
            throw new InsufficientFundsException("Insufficient funds. Current balance: " + senderWallet.getBalance());
        }

        senderWallet.setBalance(senderWallet.getBalance().subtract(request.amount()));
        recipientWallet.setBalance(recipientWallet.getBalance().add(request.amount()));

        walletRepository.save(senderWallet);
        walletRepository.save(recipientWallet);

        WalletTransaction debitTx = WalletTransaction.builder()
                .walletId(senderWallet.getId())
                .transactionType(TransactionType.TRANSFER_SENT)
                .amount(request.amount())
                .counterpartyId(recipientWallet.getId())
                .description(request.description() != null ? request.description() : "Transfer Sent")
                .referenceId(effectiveRefId)
                .build();
        WalletTransaction savedDebit = transactionRepository.saveAndFlush(debitTx);

        WalletTransaction creditTx = WalletTransaction.builder()
                .walletId(recipientWallet.getId())
                .transactionType(TransactionType.TRANSFER_RECEIVED)
                .amount(request.amount())
                .counterpartyId(senderWallet.getId())
                .description(request.description() != null ? request.description() : "Transfer Received")
                .referenceId(effectiveRefId)
                .build();
        transactionRepository.save(creditTx);

        outboxService.enqueue("WALLET", senderWallet.getId(), TransactionCompletedEvent.builder()
                .eventId(UUID.randomUUID())
                .schemaVersion(1)
                .eventType("TRANSFER_COMPLETED")
                .senderUserId(senderUserId)
                .recipientUserId(request.recipientUserId())
                .amount(request.amount())
                .currency(senderWallet.getCurrency())
                .correlationId(MDC.get("correlationId"))
                .timestamp(Instant.now())
                .build());

        return new TransferResponse(
                savedDebit.getId(),
                senderUserId,
                request.recipientUserId(),
                request.amount(),
                senderWallet.getBalance(),
                "COMPLETED",
                savedDebit.getTimestamp()
        );
    }

    @Transactional
    public List<TransactionHistoryResponse> getTransactionHistory(UUID userId) {
        Wallet wallet = getOrCreateWalletByUserId(userId);
        List<WalletTransaction> transactions = transactionRepository.findByWalletIdOrderByTimestampDesc(wallet.getId());

        return transactions.stream().map(this::mapToHistoryResponse).collect(Collectors.toList());
    }

    @Transactional
    public org.springframework.data.domain.Page<TransactionHistoryResponse> getTransactionHistoryPaged(
            UUID userId, org.springframework.data.domain.Pageable pageable) {
        Wallet wallet = getOrCreateWalletByUserId(userId);
        return transactionRepository.findByWalletIdOrderByTimestampDesc(wallet.getId(), pageable)
                .map(this::mapToHistoryResponse);
    }

    @Transactional(readOnly = true)
    public java.util.Optional<TransactionHistoryResponse> findTransactionByReference(UUID userId, String referenceId) {
        return walletRepository.findByUserId(userId)
                .flatMap(wallet -> transactionRepository.findByWalletIdAndReferenceId(wallet.getId(), referenceId))
                .map(this::mapToHistoryResponse);
    }

    private TransactionHistoryResponse mapToHistoryResponse(WalletTransaction tx) {
        return new TransactionHistoryResponse(
                tx.getId(),
                tx.getTransactionType().name(),
                tx.getAmount(),
                tx.getCounterpartyId(),
                tx.getDescription(),
                tx.getReferenceId(),
                tx.getTimestamp()
        );
    }

    private WalletResponse mapToResponse(Wallet wallet) {
        return new WalletResponse(
                wallet.getId(),
                wallet.getUserId(),
                wallet.getBalance(),
                wallet.getCurrency(),
                wallet.getStatus().name()
        );
    }
}