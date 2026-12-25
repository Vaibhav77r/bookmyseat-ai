# BookMySeat AI — Measured Local Benchmarks & Contention Evidence

> All numbers below were measured directly on this isolated Windows host (`local` profile, H2 PostgreSQL compatibility mode, loopback `127.0.0.1:8080`, Python FastAPI ML on `127.0.0.1:8000`) with **zero fabricated metrics**. Contention correctness, payment correctness, and read latency are reported separately. Sustained multi-replica PostgreSQL/Redis/Kafka throughput benchmarks are **blocked locally** because Docker Engine, PostgreSQL, Redis, and Kafka are not installed on this host.

## 1. Test Environment
- **Date**: `2026-12-24T09:27:57.759Z`
- **Host**: Windows, Java `21.0.12`, Node `25.6.0`, Python `3.12.10`
- **Backend**: Spring Boot `4.1.4`, HikariCP (`maximum-pool-size=12`, `connection-timeout=5000ms`), `open-in-view=false`, `jdbc.batch_size=40`
- **Database**: H2 `2.4.240` in-memory PostgreSQL mode (`local` profile)
- **Distributed Store**: `InMemoryDistributedStore` (bounded rate-limit buckets, atomic lock guard)
- **Command**: `node tests/benchmark_v2.mjs` (`BASE_URL=http://127.0.0.1:8080`)

## 2. Read Latency & Throughput (Below 90 req/min Search Rate Limit)
| Endpoint | Requests | Concurrency | Throughput (RPS) | P50 (ms) | P95 (ms) | P99 (ms) | Error % |
|---|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/v1/events` (batched SQL) | 30 | 10 | **166.9** | 47.80 | 82.99 | 84.50 | 0.00% |
| `GET /api/v1/events/evt_solaris/seats` (authoritative DB) | 30 | 10 | **404.5** | 21.59 | 31.79 | 34.98 | 0.00% |

## 3. Same-Seat Contention Race (25 Simultaneous Requests, 2 Accounts)
- **Target Showtime / Seat**: `st_sol_2` / `C1`
- **Contenders**: `25` simultaneous authenticated HTTP lock requests with distinct `lockToken`s alternating across Aarav and Priya
- **Winners (`HTTP 200`)**: **`1`**
- **Conflicts (`HTTP 409`)**: **`24`**
- **Other Errors**: **`0`**
- **Double-Booked**: **`false`**
- **Wall-Clock Duration**: **`51.12 ms`**
- **Latency**: P50 **`40.82 ms`**, P95 **`47.61 ms`**, P99 **`48.06 ms`**

## 4. Provider Contract & Payment Race (Local HTTP Fixture, `TEST` Mode)
- Command: `node tests/provider-contract.mjs`
- Racing **5 simultaneous `POST /api/v1/payments/verify` calls + 1 valid signed raw-byte `payment.captured` webhook** yielded **exactly 1 ticket** (`all HTTP 200`).
- Tampered whitespace raw webhook returned `HTTP 401`; mismatched provider amount returned `HTTP 400`; duplicate `X-Razorpay-Event-Id` returned `DUPLICATE_IGNORED`; late `payment.failed` returned `IGNORED_LATE_FAILURE` without downgrading `CONFIRMED`; late `payment.captured` after hold expiry and reallocation returned `LATE_CAPTURE_REFUND_QUEUED`, left the new owner's seat intact, and submitted a refund to the local HTTP provider fixture.

## 5. Pending External Benchmarks
- `tests/postgres.py` against an isolated PostgreSQL + Redis environment (`BMS_DISPOSABLE_DATABASE=yes`, `BMS_TEST_DSN=...`)
- `infra/k6/flash_sale.js` sustained multi-replica load testing (`k6` / `jmeter` and Docker absent on this host)
