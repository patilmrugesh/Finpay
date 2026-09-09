package com.finpay.payment_service.service;

import com.finpay.payment_service.model.IdempotencyRecord;
import com.finpay.payment_service.repository.IdempotencyRecordRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
public class IdempotencyService {

    private final IdempotencyRecordRepository repository;

    public IdempotencyService(IdempotencyRecordRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public boolean startProcessing(String idempotencyKey) {
        try {
            repository.saveAndFlush(new IdempotencyRecord(idempotencyKey, "IN_PROGRESS", null));
            return true;
        } catch (DataIntegrityViolationException e) {
            return false; // Key already registered
        }
    }

    public Optional<IdempotencyRecord> findExisting(String idempotencyKey) {
        return repository.findById(idempotencyKey);
    }

    @Transactional
    public void completeProcessing(String idempotencyKey, String responseJson) {
        repository.findById(idempotencyKey).ifPresent(record -> {
            record.setStatus("COMPLETED");
            record.setResponseBody(responseJson);
            repository.save(record);
        });
    }

    @Transactional
    public void failProcessing(String idempotencyKey) {
        repository.deleteById(idempotencyKey);
    }
}