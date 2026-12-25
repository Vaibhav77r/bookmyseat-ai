# BookMySeat AI v2 — Architectural Upgrade & Implementation Plan

## 1. Existing Repository Audit (Preserved Intact)
The original prototype remains untouched and runnable at `http://localhost:3001`:
- **`server/`**: Node.js + Express + `node:sqlite` + `ws` + `qrcode` (12 events, 6 venues, 28 showtimes, atomic SQLite locks, 5-min hold sweeper, promo/GST checkout, HMAC QR verify, partial cancel/refunds, 5 offline JS AI engines).
- **`client/`**: React 18 + Vite + TypeScript + Tailwind CSS + Recharts (Discover, Event Detail, Live Seat Map, Checkout Drawer, My Tickets, Verify QR, Analytics & Concurrency Lab, 12 posters in `client/public/posters/`).
- **`tests/verify.mjs`**: 10/10 passing end-to-end tests.

## 2. Environment Check & Dual-Mode Strategy
Tools installed locally on this Windows host:
- **Java 21.0.12 LTS** + **Apache Maven 3.9.14**
- **Python 3.12.10** + **pip 25.0.1**
- **Node.js v25.6.0** + **npm 11.8.0**
- Missing local daemons: Docker, PostgreSQL, Redis, Apache Kafka, k6/JMeter.

**Honest Architecture**:
- **`prod` / `docker` profile**: Connects to real PostgreSQL (+ `pgvector`), Redis (Sorted Sets, Lua atomic locks, rate limiting, cache-aside), Apache Kafka (KRaft, Saga topics, DLQ), Razorpay live/test API, Prometheus/Grafana/OpenTelemetry collector via `docker-compose.yml`.
- **`local` profile**: Runs the exact same Spring Boot 4.x codebase, controllers, JPA entities, Flyway SQL, transactional constraints, Saga outbox state machine, ZXing QR signing, Spring Security JWT + BCrypt, Resilience4j circuit breakers, and Micrometer metrics against **H2 in PostgreSQL compatibility mode** + **thread-safe in-memory Sorted-Set/atomic lock/outbox broker adapters** so the entire distributed backend compiles, executes, and passes JUnit 5 + live HTTP concurrency benchmarks right on this machine!

## 3. Directory Additions (Zero Overwrites to Existing Code)
- `backend/` — Java 21 + Spring Boot 4.x + Maven primary business backend (`:8080`)
- `ai-service/` — Python 3.12 + FastAPI + Scikit-learn + Pandas + NumPy ML microservice (`:8000`)
- `frontend/` — Next.js App Router + React + TypeScript + Tailwind CSS + shadcn-style UI + Framer Motion + TanStack Query + Zustand + Recharts (`:3000`)
- `infra/` — PostgreSQL/pgvector init, Prometheus scrape + alerts, Grafana dashboards, OTel collector config, k6 load-test script, AWS deployment templates
- `docs/` — Architecture/Saga guide & measured benchmark report
- `docker-compose.yml` — Full local multi-container orchestration

## 4. Phased Implementation Matrix

| Phase | Feature Set | Backend (`backend/`) | AI (`ai-service/`) | Frontend (`frontend/`) |
|---|---|---|---|---|
| 1 | Flash-Sale Engine & Concurrency | Redis ZSET/atomic Lua + local atomic fallback, DB optimistic/unique constraints, waiting room throughput ETA, idempotency | — | `/flash-sale` live waiting room + flash config modal + interactive seat map |
| 2 | Distributed Saga & Outbox + Kafka | `OutboxEvent`, `BookingAuditLog`, `NotificationEvent`, Kafka producer/consumer + retry + DLQ + compensation + Razorpay webhook + reconciliation | — | Booking saga trace & live status feed |
| 3 | AI Fraud & Bot Detection | `FraudAnalysis`, `RiskAssessment`, Resilience4j client, configurable actions (`ALLOW`/`VERIFY`/`RESTRICT`/`MANUAL_REVIEW`) | Scikit-learn `IsolationForest` + logistic risk classifier (0–100 + explainable indicators) | `/admin/fraud` monitoring dashboard & live scoring tester |
| 4 | AI Dynamic Pricing & Context Recommendations | `PricingRecommendation`, `PriceHistory` (approval-gated!), `user_events`/affinity + pgvector SQL | Scikit-learn demand/pricing regressor + TF-IDF/SVD + optional Sentence-Transformers semantic recs | `/organizer/pricing` approval dashboard + Home personalized rows |
| 5 | Intelligent Waitlist & Collaborative Group Booking | `WaitlistEntry`, Redis ZSET fair promotion, claim window sweeper, `GroupBooking`, `GroupMember`, split pay, WebSocket sync | Adjacent graph-based seat optimization | `/waitlist`, `/group/[code]` collaborative room |
| 6 | Anti-Counterfeit Digital Tickets | ZXing QR generation, HMAC-SHA256 compact payload (no PII), states (`ACTIVE`/`TRANSFERRED`/`USED`/`CANCELLED`/`EXPIRED`), `TicketTransfer`, `TicketCheckIn`, atomic check-in | — | `/tickets`, `/verify` scanner console, transfer modal |
| 7 | Observability & Self-Healing | Actuator + Micrometer Prometheus, Resilience4j circuit breaker/retry/bulkhead/time-limiter, Redis rate limiter, smart cache-aside, graceful degradation | `/health`, `/metrics` | `/admin/observability` live metrics, breakers, system modes |
| 8 | Testing, Benchmarks & Deployment | JUnit 5 + Mockito + MockMvc tests for all 12 mandatory scenarios + Testcontainers PostgreSQL/Redis/Kafka integration suite | Python pytest ML verification | Next.js production build + Playwright smoke + k6 script + real measured benchmark report |

## 5. New Database Entities (PostgreSQL / Flyway)
Core (`V1__core_schema.sql`): `users`, `venues`, `events`, `showtimes`, `seats`, `bookings`, `booking_tickets`, `payments`, `refunds`, `reviews`, `user_saved_events`.
Distributed & AI (`V2__distributed_features.sql`): `flash_sales`, `waiting_queue`, `fraud_analysis`, `risk_assessment`, `pricing_recommendation`, `price_history`, `outbox_event`, `processed_event`, `booking_audit_log`, `notification_event`, `waitlist_entry`, `group_booking`, `group_member`, `ticket_transfer`, `ticket_check_in`, `system_metric`.
Seed (`V3__seed_data.sql`): Rich multi-category events, venues, showtimes, demo users, flash-sale event, historical pricing/velocity data.
