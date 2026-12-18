-- Ensure unique constraint on (wallet_id, reference_id) exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uk_wallet_reference'
    ) THEN
        ALTER TABLE wallet_transactions
            ADD CONSTRAINT uk_wallet_reference UNIQUE (wallet_id, reference_id);
    END IF;
END $$;

-- Monetary integrity constraints
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_wallets_balance_non_negative'
    ) THEN
        ALTER TABLE wallets
            ADD CONSTRAINT chk_wallets_balance_non_negative CHECK (balance >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_wallet_tx_amount_positive'
    ) THEN
        ALTER TABLE wallet_transactions
            ADD CONSTRAINT chk_wallet_tx_amount_positive CHECK (amount > 0);
    END IF;
END $$;

-- Index for fast paginated transaction history queries
CREATE INDEX IF NOT EXISTS idx_wallet_tx_wallet_ts
    ON wallet_transactions (wallet_id, timestamp DESC);
