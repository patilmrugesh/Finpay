# Architecture Decision Records (ADRs)

## ADR-001: Database-per-Service with Flyway & `ddl-auto: validate`
- **Decision:** Separate PostgreSQL databases (`finpay_auth_db`, `finpay_wallet_db`, `finpay_payment_db`, `finpay_audit_db`) managed exclusively by Flyway migrations, with Hibernate set to `ddl-auto: validate`.
- **Trade-off:** Prevents accidental schema drift and cross-service table coupling; requires explicit migration scripts for every schema evolution.

## ADR-002: Deterministic UUID-Ordered Pessimistic Locking over Redis Distributed Locks
- **Decision:** Use PostgreSQL `SELECT ... FOR UPDATE` (`LockModeType.PESSIMISTIC_WRITE`) acquired in deterministic `UUID.compareTo` order for P2P transfers, rather than Redis distributed locks.
- **Trade-off:** Guarantees ACID balance conservation and eliminates AB-BA deadlocks (verified with 0 deadlocks across 1.16M+ commits) without risking split-brain lock expiry in Redis.

## ADR-003: Transactional Outbox (`FOR UPDATE SKIP LOCKED`) with At-Least-Once Kafka Delivery
- **Decision:** Persist `outbox_events` in the same PostgreSQL transaction as wallet ledger mutations, and poll via `FOR UPDATE SKIP LOCKED` with synchronous Kafka broker acks.
- **Trade-off:** Guarantees zero phantom events on DB rollback and horizontal publisher safety. Semantics are **at-least-once**, paired with idempotent PostgreSQL (`audit-service`) and Redis (`notification-service`) consumers.

## ADR-004: User/Operation-Scoped Idempotency + `PENDING_RECONCILIATION`
- **Decision:** Scope `idempotency_records` by `(user_id, operation, idempotency_key)` with SHA-256 request payload hashing, deterministic `external_transaction_reference`, and `PENDING_RECONCILIATION` state on downstream timeouts.
- **Trade-off:** Prevents cross-user key collisions and avoids blindly marking timed-out payments `FAILED` when the wallet may already be credited; requires a scheduled reconciliation loop.

## ADR-005: Atomic Redis Lua Rate Limiting with Resilience4j Fallback
- **Decision:** Enforce per-IP (`5/10s`) and per-user (`3/10s`) fixed-window limits in Redis via an atomic Lua script, falling back to an in-memory `RateLimiterRegistry` if Redis is unavailable.
- **Trade-off:** Prevents a single user from exhausting global quotas while preserving gateway availability during Redis outages.
