-- Partial index tailored for:
--   WHERE status = 'PENDING' AND next_attempt_at <= NOW() ORDER BY created_at ASC LIMIT N
-- Allows PostgreSQL to perform an Index Scan in created_at order and stop at LIMIT N
-- without a full-table Seq Scan or disk merge sort.
CREATE INDEX IF NOT EXISTS idx_outbox_pending_created
    ON outbox_events (created_at ASC, next_attempt_at)
    WHERE status = 'PENDING';
