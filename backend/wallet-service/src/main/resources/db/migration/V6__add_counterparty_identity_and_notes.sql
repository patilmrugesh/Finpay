ALTER TABLE wallet_transactions
    ADD COLUMN counterparty_user_id UUID,
    ADD COLUMN counterparty_name VARCHAR(255),
    ADD COLUMN counterparty_finpay_id VARCHAR(64),
    ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED';

CREATE INDEX idx_wallet_tx_conversation
    ON wallet_transactions (wallet_id, counterparty_user_id, timestamp DESC);
