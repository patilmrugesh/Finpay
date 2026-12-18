CREATE TABLE IF NOT EXISTS system_audit_logs (
    id UUID PRIMARY KEY,
    event_id UUID NOT NULL UNIQUE,
    event_type VARCHAR(255) NOT NULL,
    actor_user_id UUID,
    counterparty_user_id UUID,
    amount DECIMAL(19, 4),
    currency VARCHAR(255),
    correlation_id VARCHAR(255),
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_actor
    ON system_audit_logs (actor_user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_audit_event_id
    ON system_audit_logs (event_id);
