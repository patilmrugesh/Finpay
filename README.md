# 💳 FinPay — Distributed Digital Wallet & Payment Platform

**FinPay** is a distributed digital wallet and payment platform built with **Java 21, Spring Boot 4.1.1, Spring Cloud 2025.1.2, PostgreSQL 16, Redis 7, Apache Kafka (KRaft), Docker Compose, Spring Cloud Gateway Server WebMVC, OpenFeign, Resilience4j, Flyway, and Testcontainers**.

The project demonstrates:

* 🔐 Perimeter security, JWT authentication, header-spoofing protection, and wallet ownership enforcement
* 💰 Digital wallet and payment processing with `BigDecimal(19,4)` fixed precision and DB `CHECK` constraints
* 🔄 User- and operation-scoped idempotency with SHA-256 request payload hashing and stale `IN_PROGRESS` recovery
* 🔁 Durable payment state machine (`INITIATED` → `PENDING_RECONCILIATION` / `SUCCESS` / `FAILED`) with automated reconciliation
* 📤 Transactional Outbox (`FOR UPDATE SKIP LOCKED`) with at-least-once Kafka delivery, exponential backoff, and Dead Letter Topic (DLT) consumers
* ⚡ Atomic Redis Lua per-user / per-IP rate limiting (with Resilience4j fallback) and circuit breakers
* 🔒 Deterministic UUID-ordered pessimistic row locking (`SELECT ... FOR UPDATE`) preventing AB-BA deadlocks
* 🐘 Database-per-service isolation in PostgreSQL with Flyway migrations and Hibernate `ddl-auto: validate`
* 🧪 Automated JUnit 5, Mockito, Testcontainers (PostgreSQL & Redis), and 100-thread concurrency test suites

> **Project status (v1.1.0):** All 6 backend microservices and the React/TypeScript consumer frontend are operational and verified via Docker Compose, Testcontainers, Vitest, and Playwright E2E.

## ✨ What's New in v1.1.0 (Consumer Payment Experience)

* **Public FinPay IDs (`name@finpay`):** Unique, case-insensitive handles chosen at registration with live availability checks, reserved-word protection, and Flyway backfill (`V2__add_finpay_id_to_users.sql`).
* **People & Payment Conversations:** Search by exact FinPay ID (rate-limited, zero private email/balance exposure) and view chronological payment timelines with notes, date separators, pagination, and interactive receipts.
* **Counterparty Identity Snapshots:** Trusted backend identity resolution *outside* `PESSIMISTIC_WRITE` lock boundaries (`V6__add_counterparty_identity_and_notes.sql`), ensuring both senders and recipients see counterparty names and FinPay IDs.
* **QR Receive & Scan:** Generate/download/share your personal FinPay QR code and verify recipients via QR image upload or camera scan before confirming payment.
* **Consumer-First UI & Auth Hardening:** Session-aware logo navigation, route guards (`PublicOnlyRoute` / `ProtectedRoute`), mobile bottom navigation, and developer console gated to `/dev/console` (`VITE_ENABLE_DEV_CONSOLE=true`, `TELEMETRY_ENABLED=false` by default in prod).

## 📸 Screenshots (v1.1.0)

| Landing Page | Wallet Home | Payment Conversation | Receive QR |
| :---: | :---: | :---: | :---: |
| ![Landing](docs/screenshots/v1.1-landing-desktop.png) | ![Dashboard](docs/screenshots/v1.1-dashboard-desktop.png) | ![Conversation](docs/screenshots/v1.1-conversation-desktop.png) | ![Receive QR](docs/screenshots/v1.1-receive-qr-desktop.png) |

- Architecture Decision Records: [docs/ADR.md](docs/ADR.md)
- Deployment Guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

---

## 📑 Table of Contents

* [Architecture](#-architecture)
* [Services](#-services)
* [Technology Stack](#-technology-stack)
* [Core Features](#-core-features)
* [Security Architecture](#-security-architecture)
* [Database Architecture](#-database-architecture)
* [Project Structure](#-project-structure)
* [Prerequisites](#-prerequisites)
* [Getting Started](#-getting-started)
* [API Usage](#-api-usage)
* [Testing Fault Tolerance](#-testing-fault-tolerance)
* [Idempotency](#-idempotency)
* [Distributed Tracing](#-distributed-tracing)
* [Concurrency Control](#-concurrency-control)
* [Engineering Guidelines](#-engineering-guidelines)
* [Roadmap](#-roadmap)
* [Future Improvements](#-future-improvements)

---

# 🏗️ Architecture

FinPay follows a **microservices architecture** with strict database isolation.

All external requests must enter through the **API Gateway**. Internal services reject requests that do not contain the gateway's internal authentication token.

```text
                         ┌──────────────────┐
                         │     Angular      │
                         │      :4200       │
                         └────────┬─────────┘
                                  │
                                  │ HTTP
                                  ▼
                    ┌───────────────────────────┐
                    │       API Gateway         │
                    │          :8083            │
                    │                           │
                    │ • JWT Validation          │
                    │ • Request Routing         │
                    │ • Rate Limiting           │
                    │ • Circuit Breakers         │
                    │ • Correlation IDs         │
                    └─────────────┬─────────────┘
                                  │
                     X-Internal-Gateway-Token
                     X-Correlation-ID
                                  │
             ┌────────────────────┼────────────────────┐
             │                    │                    │
             ▼                    ▼                    ▼
     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
     │ Auth Service │     │Wallet Service│     │Payment Service│
     │    :8082     │     │    :8084     │◄────│    :8086      │
     │              │     │              │     │               │
     │ • Register   │     │ • Balance    │     │ • Payments    │
     │ • Login      │     │ • Deposit    │     │ • Charges     │
     │ • JWT        │     │ • Withdrawal │     │ • Idempotency │
     └──────┬───────┘     └──────┬───────┘     └──────┬────────┘
            │                    │                    │
            ▼                    ▼                    ▼
     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
     │   Auth DB    │     │  Wallet DB   │     │ Payment DB   │
     │    :5434     │     │    :5435     │     │    :5436     │
     └──────────────┘     └──────────────┘     └──────────────┘
```

### Request Flow

```text
Client
  │
  ▼
API Gateway
  │
  ├── Validate JWT
  ├── Generate/propagate X-Correlation-ID
  ├── Add internal gateway token
  ├── Apply RateLimiter
  └── Apply CircuitBreaker
  │
  ▼
Target Microservice
  │
  ├── Validate internal gateway token
  ├── Process request
  └── Propagate tracing headers
  │
  ▼
Database / Downstream Service
```

---

# 📦 Services

| Service                  |   Port | Responsibility                                                                 | Status    |
| ------------------------ | -----: | ------------------------------------------------------------------------------ | --------- |
| **API Gateway**          | `8083` | Routing, JWT validation, Redis Lua per-user/IP rate limiting, circuit breakers | 🟢 Active |
| **Auth Service**         | `8082` | Registration, authentication, BCrypt, JWT generation                           | 🟢 Active |
| **Wallet Service**       | `8084` | Wallets, balances, deposits, withdrawals, P2P transfers, Transactional Outbox  | 🟢 Active |
| **Payment Service**      | `8086` | Payment processing, scoped idempotency, reconciliation, OpenFeign client       | 🟢 Active |
| **Notification Service** | `8085` | Kafka consumer (`wallet-transactions`), Redis deduplication, alert logging     | 🟢 Active |
| **Audit Service**        | `8087` | Kafka consumer (`wallet-transactions`), PostgreSQL immutable audit log         | 🟢 Active |

---

# 🛠️ Technology Stack

| Category              | Technology                             |
| --------------------- | -------------------------------------- |
| Language              | **Java 21**                            |
| Backend               | **Spring Boot 4.1.1**                  |
| API Gateway           | **Spring Cloud Gateway Server WebMVC** |
| Security              | **Spring Security + JWT**              |
| Authentication        | **HMAC-SHA384 JWT**                    |
| Service Communication | **Spring Cloud OpenFeign**             |
| Messaging             | **Apache Kafka (KRaft) + Transactional Outbox** |
| Rate Limiting         | **Redis 7 (Atomic Lua) + Resilience4j fallback** |
| Fault Tolerance       | **Resilience4j Circuit Breaker**       |
| Database              | **PostgreSQL 16**                      |
| Persistence           | **Spring Data JPA / Hibernate (`validate`)** |
| Database Migrations   | **Flyway**                             |
| Containerization      | **Docker / Docker Compose (`docker-compose.prod.yml`)** |
| Observability         | **MDC + X-Correlation-ID + Actuator + Micrometer** |
| Monetary Calculations | **BigDecimal (19,4)**                  |
| Testing               | **JUnit 5 + Mockito + Testcontainers** |
| Build Tool            | **Maven**                              |

---

# ✨ Core Features

## 🔐 Authentication & Authorization

FinPay uses Spring Security and JWT-based authentication.

The authentication flow is:

```text
Register
   │
   ▼
Auth Service
   │
   ▼
User stored in Auth DB
   │
   ▼
Login
   │
   ▼
JWT issued
   │
   ▼
Client
```

Authenticated requests include:

```http
Authorization: Bearer <JWT>
```

The API Gateway validates the JWT before forwarding requests to downstream services.

---

## 🛡️ Perimeter Security

The API Gateway acts as the **single public entry point**.

Internal services are not intended to be directly accessible by external clients.

The gateway adds:

```http
X-Internal-Gateway-Token: <internal-token>
```

Downstream services validate this header and reject unauthorized direct requests with:

```http
HTTP 403 Forbidden
```

This creates a simple perimeter-security model:

```text
Internet / Client
       │
       ▼
 API Gateway
       │
       │ trusted internal request
       ▼
Microservices
```

---

# ⚡ Fault Tolerance

FinPay uses **Resilience4j** at the API Gateway.

### Circuit Breaker

Circuit breakers protect the system when downstream services become unavailable.

Example:

```text
Client
  │
  ▼
Gateway
  │
  ▼
Payment Service
  │
  X  Service unavailable
  │
  ▼
Circuit Breaker
  │
  ▼
503 Service Unavailable
```

The gateway returns a structured fallback response instead of exposing low-level connection errors.

---

## 🚦 Rate Limiting

Sensitive payment endpoints are protected using a Resilience4j rate limiter.

Current configuration:

```text
Payment requests:
3 requests / 10 seconds
```

Excessive requests receive:

```http
429 Too Many Requests
```

Example:

```text
Request 1 → 200
Request 2 → 200
Request 3 → 200
Request 4 → 429
Request 5 → 429
Request 6 → 429
```

---

# 🔄 Payment Processing & Idempotency

Payment requests are protected against duplicate execution using a database-backed **idempotency mechanism**.

Clients provide:

```http
Idempotency-Key: pay-txn-1001
```

The payment service stores the key and associated result in:

```text
idempotency_records
```

### Example

First request:

```text
POST /api/payments/charge
Idempotency-Key: pay-txn-1001
```

```text
Request
   │
   ▼
Payment Service
   │
   ├── Check idempotency_records
   │
   ├── Key does not exist
   │
   ├── Process payment
   │
   ├── Credit wallet
   │
   └── Store result
```

A repeated request with the same key:

```text
Request
   │
   ▼
Payment Service
   │
   ├── Find existing key
   │
   └── Return previous result
```

This prevents duplicate wallet credits caused by:

* Network retries
* Client retries
* Duplicate button clicks
* Request replay
* Timeout/retry behavior

---

# 🧵 Distributed Request Tracing

FinPay implements request correlation using:

```http
X-Correlation-ID
```

If the client does not provide one, the Gateway generates a UUID.

Example:

```text
Client
  │
  │ X-Correlation-ID: generated UUID
  ▼
Gateway
  │
  ▼
Auth / Wallet / Payment
  │
  ▼
OpenFeign
  │
  ▼
Downstream Service
```

The correlation ID is:

* Generated at the Gateway
* Stored in MDC
* Included in application logs
* Propagated through OpenFeign
* Returned in the HTTP response

Example:

```http
X-Correlation-ID: 550e8400-e29b-41d4-a716-446655440000
```

This allows a single transaction to be traced across multiple services.

---

# 🔒 Concurrency Control

Wallet operations use **JPA Optimistic Locking**.

Wallet entities contain a version field:

```java
@Version
private Long version;
```

This prevents concurrent requests from silently overwriting each other's updates.

Example:

```text
Wallet Balance = ₹1000

Request A ───────┐
                 │
                 ▼
             Version 5
                 │
                 ▼
            Update ₹900
                 │
                 ▼
             Version 6


Request B ───────┐
                 │
                 ▼
             Version 5
                 │
                 ▼
         Version mismatch
                 │
                 ▼
          Update rejected
```

This is particularly important for financial operations where lost updates can cause incorrect balances.

---

# 💰 Monetary Precision

All monetary values use:

```java
java.math.BigDecimal
```

Example:

```java
BigDecimal amount = new BigDecimal("100.00");
```

Floating-point types such as:

```java
double
float
```

are intentionally avoided for financial calculations.

---

# 🗄️ Database Architecture

FinPay follows a strict **database-per-service** architecture.

Each service owns its database.

```text
Auth Service
     │
     ▼
finpay_auth_db


Wallet Service
     │
     ▼
finpay_wallet_db


Payment Service
     │
     ▼
finpay_payment_db
```

### Database Isolation

| Service | Database            | Host Port |
| ------- | ------------------- | --------: |
| Auth    | `finpay_auth_db`    |    `5434` |
| Wallet  | `finpay_wallet_db`  |    `5435` |
| Payment | `finpay_payment_db` |    `5436` |

Cross-service database queries are prohibited.

Services communicate through APIs rather than directly accessing another service's database.

---

# 🐳 Docker Database Setup

PostgreSQL databases are provisioned using Docker Compose.

### Start databases

```bash
docker compose up -d
```

### Verify containers

```bash
docker ps
```

Expected containers:

```text
finpay-auth-db
finpay-wallet-db
finpay-payment-db
```

### Database Configuration

| Container           | Database            | Username      | Password |
| ------------------- | ------------------- | ------------- | -------- |
| `finpay-auth-db`    | `finpay_auth_db`    | `finpay_user` | `0000`   |
| `finpay-wallet-db`  | `finpay_wallet_db`  | `finpay_user` | `0000`   |
| `finpay-payment-db` | `finpay_payment_db` | `finpay_user` | `0000`   |

> **Security note:** The credentials above are intended for local development only. Production deployments should use environment variables or a secrets manager.

---

# 📁 Project Structure

A recommended repository structure is:

```text
finpay/
│
├── api-gateway/
│   └── src/
│
├── auth-service/
│   └── src/
│
├── wallet-service/
│   └── src/
│
├── payment-service/
│   └── src/
│
├── frontend/
│   └── src/
│
├── docker-compose.yml
│
└── README.md
```

Each microservice maintains its own:

* Controllers
* Services
* Repositories
* Entities
* DTOs
* Security configuration
* Flyway migrations
* Application configuration

---

# 🚀 Getting Started

## Prerequisites

Install the following:

* **Java 21**
* **Maven**
* **Docker**
* **Docker Compose**
* **Git**
* **Node.js + npm** *(for Angular frontend)*

Verify Java:

```bash
java -version
```

Verify Maven:

```bash
mvn -version
```

Verify Docker:

```bash
docker --version
```

---

## 1. Clone the Repository

```bash
git clone <repository-url>

cd finpay
```

---

### 2. Configure Environment & Start Stack

```bash
cp .env.example .env
# Edit .env with strong secrets, then start all services:
docker compose up -d --build --wait
```

For production-style network isolation (exposing **only** `api-gateway` on port `8083`):

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
```

### 3. Run Automated Tests (Testcontainers)

Each service runs independently using Testcontainers (Docker required, no manual DB/Redis startup):

```bash
for svc in api-gateway auth-service wallet-service payment-service notification-service audit-service; do
  (cd backend/$svc && mvn test -B)
done
```

### 4. Run Reproducible `k6` Benchmarks

```bash
python3 benchmarks/setup_users.py 25
k6 run -e SCENARIO=balance_reads -e VUS=50 benchmarks/finpay_bench.js
k6 run -e SCENARIO=p2p_transfers -e VUS=25 benchmarks/finpay_bench.js
```

## 2. Start PostgreSQL

```bash
docker compose up -d
```

Verify:

```bash
docker ps
```

---

## 3. Start Backend Services

Start the services in the following order:

### Auth Service

```text
Port: 8082
```

### Wallet Service

```text
Port: 8084
```

### Payment Service

```text
Port: 8086
```

### API Gateway

```text
Port: 8083
```

The Gateway should be the only service exposed to clients.

---

# 🧪 API Testing

All external API requests should be sent through:

```text
http://localhost:8083
```

---

## 1. Register

```bash
curl -X POST http://localhost:8083/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Mrugesh Patil",
    "email": "mrugesh@finpay.com",
    "password": "password123"
  }'
```

---

## 2. Login

```bash
curl -X POST http://localhost:8083/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "mrugesh@finpay.com",
    "password": "password123"
  }'
```

Save the returned:

* JWT token
* User ID

---

# 💳 3. Charge a Payment

```bash
curl -i -X POST http://localhost:8083/api/payments/charge \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: pay-txn-1001" \
  -H "Authorization: Bearer <JWT_TOKEN>" \
  -d '{
    "amount": 100.00,
    "paymentMethod": "UPI",
    "currency": "INR"
  }'
```

The response should contain:

```http
X-Correlation-ID: <uuid>
```

---

# 💰 4. Check Wallet Balance

```bash
curl -X GET \
  http://localhost:8083/api/wallet/<USER_ID>/balance \
  -H "Authorization: Bearer <JWT_TOKEN>"
```

---

# 🧪 Testing Idempotency

Execute the same payment request twice with the same:

```http
Idempotency-Key
```

For example:

```http
Idempotency-Key: pay-txn-1001
```

The second request should return the previously stored result rather than executing another wallet credit.

This verifies that the payment operation is **transactionally idempotent**.

---

# 🚦 Testing Rate Limiting

The payment endpoint currently allows approximately:

```text
3 requests / 10 seconds
```

Run:

```bash
for i in {1..6}; do
  curl -s -o /dev/null \
    -w "Request $i: HTTP %{http_code}\n" \
    -X POST http://localhost:8083/api/payments/charge \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer <JWT_TOKEN>" \
    -d '{
      "amount": 10.00,
      "paymentMethod": "UPI"
    }'
done
```

Expected behavior:

```text
Request 1 → 200
Request 2 → 200
Request 3 → 200
Request 4 → 429
Request 5 → 429
Request 6 → 429
```

> Exact results can depend on the configured rate-limiter policy and timing between requests.

---

# 🔌 Testing Circuit Breaker Fallback

### Step 1 — Stop Payment Service

Stop:

```text
Payment Service :8086
```

### Step 2 — Send a Payment Request

```bash
curl -i -X POST \
  http://localhost:8083/api/payments/charge \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <JWT_TOKEN>" \
  -d '{
    "amount": 10.00,
    "paymentMethod": "UPI"
  }'
```

The Gateway should detect the downstream failure and return:

```http
503 Service Unavailable
```

with a structured fallback response.

---

# 🔄 Payment Processing Flow

A typical payment request follows this flow:

```text
Client
  │
  ▼
API Gateway
  │
  ├── JWT validation
  ├── Rate limiter
  ├── Circuit breaker
  └── Correlation ID
  │
  ▼
Payment Service
  │
  ├── Validate payment request
  │
  ├── Check Idempotency-Key
  │
  ├── Process payment
  │
  ▼
Wallet Service
  │
  ├── Validate internal token
  ├── Update wallet
  ├── Optimistic locking
  └── Commit transaction
  │
  ▼
Payment Service
  │
  ├── Store payment result
  └── Store idempotency result
  │
  ▼
Gateway
  │
  ▼
Client
```

---

# 🔐 Security Model

FinPay implements multiple security layers.

```text
                    Client
                      │
                      ▼
              ┌───────────────┐
              │ API Gateway   │
              ├───────────────┤
              │ JWT Validation│
              │ Rate Limiting │
              │ Circuit Break │
              └───────┬───────┘
                      │
          Internal Gateway Token
                      │
                      ▼
             ┌────────────────┐
             │ Microservices  │
             ├────────────────┤
             │ Token Validation│
             │ Business Rules │
             └────────────────┘
```

### Security mechanisms

* JWT authentication
* Gateway-level JWT validation
* Internal gateway token
* Service-level perimeter validation
* Rate limiting
* Circuit breakers
* Database isolation
* Idempotency protection
* Optimistic locking

---

# 🧵 Service-to-Service Communication

FinPay uses **Spring Cloud OpenFeign** for internal communication.

For example:

```text
Payment Service
      │
      │ OpenFeign
      ▼
Wallet Service
```

Feign interceptors propagate:

```http
X-Correlation-ID
X-Internal-Gateway-Token
```

This ensures downstream services retain both:

1. Request traceability
2. Internal trust context

---

# 🗃️ Database Migrations

Database schema changes are managed using **Flyway**.

Each service owns its migrations.

Example:

```text
src/main/resources/
└── db/
    └── migration/
        ├── V1__create_users.sql
        ├── V2__create_wallets.sql
        └── V3__create_transactions.sql
```

Flyway automatically applies migrations when the corresponding service starts.

---

# 📊 Engineering Principles

FinPay follows several important distributed-system principles.

### 1. Database-per-Service

Services must never directly access another service's database.

### 2. API-Based Communication

Cross-service data access occurs through service APIs.

### 3. Monetary Precision

Use:

```java
BigDecimal
```

for all financial calculations.

Never use:

```java
float
double
```

for monetary values.

### 4. Idempotent Payments

Every retryable payment operation should support idempotency.

### 5. Optimistic Concurrency

Wallet balance updates must protect against concurrent modifications.

### 6. Gateway as Public Perimeter

External clients communicate with backend services through:

```text
API Gateway :8083
```

rather than directly accessing internal services.

### 7. Correlation Everywhere

Every distributed request should be traceable using:

```http
X-Correlation-ID
```

---

# 🧭 Current Project Status

| Component                   | Status      |
| --------------------------- | ----------- |
| Authentication              | 🟢 Complete |
| JWT Security                | 🟢 Complete |
| API Gateway                 | 🟢 Complete |
| Gateway Routing             | 🟢 Complete |
| Internal Perimeter Security | 🟢 Complete |
| Wallet Management           | 🟢 Complete |
| Payment Processing          | 🟢 Complete |
| Idempotency                 | 🟢 Complete |
| Optimistic Locking          | 🟢 Complete |
| Circuit Breakers            | 🟢 Complete |
| Rate Limiting               | 🟢 Complete |
| Correlation ID Tracing      | 🟢 Complete |
| PostgreSQL                  | 🟢 Complete |
| Flyway                      | 🟢 Complete |
| Docker Infrastructure       | 🟢 Complete |
| Angular Frontend            | 🟡 Planned  |

---

# 🗺️ Roadmap

### Backend

* [ ] Refresh token support
* [ ] Role-based authorization
* [ ] Transaction history API
* [ ] Payment refunds
* [ ] Wallet transaction pagination
* [ ] Improved global exception handling
* [ ] API documentation with OpenAPI/Swagger
* [ ] Integration tests
* [ ] Testcontainers
* [ ] Centralized configuration
* [ ] Service discovery

### Observability

* [ ] OpenTelemetry
* [ ] Distributed tracing backend
* [ ] Prometheus metrics
* [ ] Grafana dashboards
* [ ] Centralized log aggregation

### Infrastructure

* [ ] Full Dockerized application stack
* [ ] Kubernetes deployment
* [ ] CI/CD pipeline
* [ ] Production secrets management
* [ ] Health checks and readiness probes

### Frontend

* [ ] Angular application
* [ ] Login / registration
* [ ] Wallet dashboard
* [ ] Balance display
* [ ] Payment interface
* [ ] Transaction history
* [ ] Payment status tracking

---

# 🚀 Future Production Improvements

Before deploying FinPay to a production financial environment, additional controls would be required, including:

* Secure secret management
* TLS/mTLS between services
* Stronger authorization policies
* Database encryption
* Audit logging
* Fraud detection
* Payment provider integration
* Transaction reconciliation
* Distributed transaction strategy
* Dead-letter handling
* Retry policies with backoff
* Database backup and recovery
* High-availability PostgreSQL
* Kubernetes orchestration
* Comprehensive integration and load testing

> FinPay is currently a **software engineering / distributed-systems project** and should not be treated as a production-ready financial system without the additional controls above.

---

# 🤝 Contributing

Contributions, suggestions, and improvements are welcome.

A typical workflow:

```bash
git checkout -b feature/my-feature

# Make changes

git add .

git commit -m "feat: add my feature"

git push origin feature/my-feature
```

Then open a pull request.

---

# 📄 License

Add your preferred license here, for example:

```text
MIT License
```

or replace this section with the license used by the project.

---

# 👨‍💻 Project

**FinPay — Distributed Digital Wallet & Payment Platform**

Built with:

```text
Java 21
Spring Boot 3
Spring Cloud Gateway
Spring Security
OpenFeign
Resilience4j
PostgreSQL
Flyway
Docker
Angular
```

**Architecture-first. Security-focused. Transaction-safe.**
