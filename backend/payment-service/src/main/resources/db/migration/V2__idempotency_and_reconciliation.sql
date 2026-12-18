-- Evolve idempotency_records to be scoped by (user_id, operation, idempotency_key)
-- with canonical request_hash, payment_id, http_status, and updated_at for stale recovery.
ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS id UUID;
UPDATE idempotency_records SET id = gen_random_uuid() WHERE id IS NULL;
ALTER TABLE idempotency_records ALTER COLUMN id SET NOT NULL;

ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS user_id UUID;
UPDATE idempotency_records SET user_id = '00000000-0000-0000-0000-000000000000' WHERE user_id IS NULL;
ALTER TABLE idempotency_records ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS operation VARCHAR(64);
UPDATE idempotency_records SET operation = 'CHARGE' WHERE operation IS NULL;
ALTER TABLE idempotency_records ALTER COLUMN operation SET NOT NULL;

ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS request_hash VARCHAR(64);
UPDATE idempotency_records SET request_hash = '' WHERE request_hash IS NULL;
ALTER TABLE idempotency_records ALTER COLUMN request_hash SET NOT NULL;

ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS http_status INTEGER;
ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS payment_id UUID;
ALTER TABLE idempotency_records ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITHOUT TIME ZONE;
UPDATE idempotency_records SET updated_at = created_at WHERE updated_at IS NULL;
ALTER TABLE idempotency_records ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE idempotency_records ALTER COLUMN status TYPE VARCHAR(32);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_records_pkey') THEN
        ALTER TABLE idempotency_records DROP CONSTRAINT idempotency_records_pkey;
    END IF;
    ALTER TABLE idempotency_records ADD CONSTRAINT idempotency_records_pkey PRIMARY KEY (id);
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_idem_user_op_key') THEN
        ALTER TABLE idempotency_records
            ADD CONSTRAINT uk_idem_user_op_key UNIQUE (user_id, operation, idempotency_key);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_idem_status_updated
    ON idempotency_records (status, updated_at);

-- Evolve payments table for reconciliation tracking and PENDING_RECONCILIATION status
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reconciliation_attempts INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_status_check') THEN
        ALTER TABLE payments DROP CONSTRAINT payments_status_check;
    END IF;
    ALTER TABLE payments ADD CONSTRAINT payments_status_check
        CHECK (status IN ('INITIATED', 'PROCESSING', 'PENDING_RECONCILIATION', 'SUCCESS', 'FAILED'));
END $$;

CREATE INDEX IF NOT EXISTS idx_payments_status_updated
    ON payments (status, updated_at);
