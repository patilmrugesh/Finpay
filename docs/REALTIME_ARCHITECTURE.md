# FinPay Real-Time Payment Notification Architecture (v1.2.0)

## End-to-End Event Flow

```text
wallet-service (PostgreSQL commit: balances + ledger + outbox_events)
  └─▶ OutboxPublisher (FOR UPDATE SKIP LOCKED)
        └─▶ Kafka topic: wallet-transactions
              └─▶ notification-service (Redis dedup: notif:event:<eventId>, 7-day TTL)
                    └─▶ SimpMessagingTemplate (/user/queue/notifications)
                          └─▶ api-gateway (:8083 /ws WebSocket relay)
                                └─▶ React RealtimeProvider (STOMP over WSS/WS)
                                      └─▶ TanStack Query invalidation (authoritative REST refetch)
```

## Security Model

1. **No JWT in URL Query Parameters:** The browser opens `/ws` to the API Gateway without any token in the URL. Authentication happens inside the STOMP `CONNECT` frame using `Authorization: Bearer <jwt>`.
2. **STOMP Channel Authorization:** `StompAuthChannelInterceptor` validates the HMAC-SHA256 JWT signature and expiration on `CONNECT`, sets the `Principal` to the trusted `userId` UUID, and rejects any `SUBSCRIBE` outside `/user/queue/notifications` or any client `SEND`.
3. **Origin & Perimeter Enforcement:** Both `api-gateway` and `notification-service` restrict WebSocket origins via `CORS_ALLOWED_ORIGINS`. `notification-service` remains private on `finpay-internal` and rejects direct requests missing `X-Internal-Gateway-Token`.
4. **Authoritative Source of Truth:** Notifications never mutate wallet balances directly in the browser; they trigger targeted TanStack Query invalidations so balances, conversations, contacts, and transaction history are refetched from PostgreSQL.

## Delivery Semantics & Scaling

- **At-Least-Once Notification Delivery:** Kafka + `notification-service` provide at-least-once event processing with Redis `SETNX` deduplication (`notif:event:<eventId>`). The frontend also deduplicates incoming `eventId`s and refetches missed transactions automatically on WebSocket reconnection. We do **not** claim exactly-once notification delivery.
- **Single-Instance vs. Multi-Instance Routing:** `notification-service` currently uses Spring's in-memory `SimpleBrokerMessageHandler`, which supports a single `notification-service` instance (and multiple browser tabs per user). Scaling `notification-service` horizontally across multiple replicas requires replacing the in-memory broker with an external STOMP broker relay (e.g., RabbitMQ) or Redis Pub/Sub fanout so events consumed on instance A reach WebSocket sessions connected to instance B.
