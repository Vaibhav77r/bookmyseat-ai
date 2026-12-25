# BookMySeat AI — Engineering Upgrade & Verification Report

**Workspace**: `d:\BookMySeat`  
**Release Version**: `2.1.0` (upgrade over existing dual-stack repository; `V1`, `V2`, `V3` preserved intact)  
**Date**: `2026-12-25`

## 1. Executive Summary
Completed a full security, payment-safety, schema, performance, UI/UX, deployment, and QA upgrade on **BookMySeat AI** while preserving the dual-stack architecture (`backend/`, `frontend/`, `ai-service/`, retained loopback-only legacy `server/` + `client/`).

- **Critical CVEs resolved**: Upgraded `next` from `15.1.3` to `15.5.31`, enforced npm `overrides` for `postcss@8.5.35` (verified nested inside `next` as `8.5.35 deduped`) and `sharp@0.35.6`; `npm --prefix frontend audit --omit=dev` now reports **`0 vulnerabilities`**.
- **Authoritative checkout & payment safety**: Added `CheckoutService.java` supporting explicit `DEMO` / `DISABLED` / `TEST` / `LIVE` modes, exact hold binding (`held_ids`, `hold_until`), required `Idempotency-Key` with mismatch `409`, raw-byte HMAC webhook verification with `payment_events` deduplication, server-side `GET /v1/payments/{id}` match checks, late-capture refund queuing, and pre-show full cancellation/refund.
- **Strict RBAC & secret hygiene**: Added `SecuritySecrets.java` (distinct ≥32-byte `JWT_SECRET` & `QR_SECRET` required in `prod`/`cloud`), 1-hour JWTs with server-side role reloading in `JwtAuthFilter`, `METRICS_TOKEN`-protected `/actuator/prometheus`, `sessionStorage` tokens with `QueryClient` cache clearing, and zero automatic logins.
- **Hardened legacy reference app**: Added `server/secrets.js` (per-installation CSPRNG secrets outside the repo), 1-hour JWTs, allowlisted demo logins, loopback bind/CORS, and preserved separate SQLite storage.
- **Dark cinema UI & standalone build**: Applied `#0b0b10` / `#15151e` / `#2b2b37` / `#aaaaba` / `#ff5665` / `#faf9fc` palette, bundled `@fontsource-variable/inter` and `@fontsource-variable/space-grotesk`, separated customer vs role-gated staff navigation bar (`lg:` responsive breakpoint), verified clean standalone build (`output: 'standalone'`) across `390`, `768`, and `1440` px.

## 2. Key Created / Modified Files
- **Migrations & Preflight**: `backend/src/main/resources/db/migration/V4__checkout_and_discovery.sql`, `infra/postgres/preflight_duplicates.sql` (`V1`–`V3` untouched).
- **Backend Security & Config**: `SecuritySecrets.java`, `JwtService.java`, `JwtAuthFilter.java`, `MetricsAuthFilter.java`, `RateLimitFilter.java`, `SecurityConfig.java`, `WebSocketConfig.java`, `GlobalExceptionHandler.java`, `AuthController.java`, `DataSeeder.java` (`@Profile("local & !prod & !cloud")`), `application*.yml`.
- **Backend Core Services**: `CheckoutService.java`, `PaymentGatewayService.java`, `SeatLockBookingService.java`, `DiscoveryService.java`, `PdfTicketService.java`, `EmailNotificationService.java`, `QrTicketService.java`, `AiIntegrationService.java`, `GroupBookingService.java`, `WaitlistService.java`, `SagaOutboxService.java`, `RealtimeBroadcaster.java`, `InventoryRelay.java`.
- **Backend Controllers**: `BookingController.java`, `EventController.java`, `TicketController.java`, `MemberController.java`, `CatalogAdminController.java`, `WaitlistGroupController.java`, `FlashSaleController.java`, `AiController.java`, `SystemAdminController.java`, `RealIntegrationsController.java`.
- **Frontend**: `frontend/package.json`, `frontend/package-lock.json`, `frontend/next.config.ts`, `frontend/.eslintrc.json`, `frontend/tailwind.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/lib/api.ts`, `src/lib/checkout.ts`, `src/store/useAuthStore.ts`, `src/components/Providers.tsx`, `src/components/AuthModal.tsx`, `src/components/Navbar.tsx`, `src/components/ui/*`, and all 11 App Router routes.
- **Legacy v1**: `server/secrets.js`, `server/auth.js`, `server/qr.js`, `server/routes/auth.js`, `server/index.js`.
- **Deployment & CI**: `.gitignore`, `backend/.dockerignore`, `frontend/.dockerignore`, `ai-service/.dockerignore`, `scripts/setup-env.mjs`, `.env.example`, `backend/Dockerfile`, `frontend/Dockerfile`, `ai-service/Dockerfile`, `docker-compose.yml`, `infra/caddy/Caddyfile`, `infra/prometheus/prometheus.yml`, `.github/workflows/ci.yml`, `docs/DEPLOYMENT.md`.
- **Verification Suites**: `backend/src/test/java/ai/bookmyseat/BookMySeatDistributedTests.java`, `tests/http-v2.mjs`, `tests/provider-contract.mjs`, `tests/benchmark_v2.mjs`, `tests/postgres.py`, `tests/browser.py`, `tests/staff.py`, `tests/requirements.txt`.

## 3. Exact Verification Commands & Observed Results

| Suite / Command | Observed Result | Notes |
|---|---|---|
| `mvn -f backend/pom.xml clean verify -B -o` | **PASS** — `14/14` JUnit tests (`0` failures, `0` errors), JAR packaged (`bookmyseat-backend-2.0.0.jar`) | Includes security `@PreAuthorize`, hold binding, idempotency mismatch, PDF `%PDF-1.4`, referral credit & cancel reversal, pricing stale check, fraud simulator isolation |
| `npm --prefix frontend run lint` | **PASS** — `0` errors (9 `react-hooks/exhaustive-deps` warnings) | ESLint 9 + `eslint-config-next@15.5.31` |
| `npm --prefix frontend run build` | **PASS** — `13/13` routes, standalone bundle built | Static assets copied into `.next/standalone` and served live |
| `npm --prefix frontend audit --omit=dev` | **PASS** — `0 vulnerabilities` | `next@15.5.31`, nested `postcss@8.5.35 deduped`, `sharp@0.35.6 overridden` |
| `pytest ai-service/tests -q` | **PASS** — `4 passed, 1 warning` (`9.64s`) | Starlette `TestClient` deprecation warning only |
| `npm test` (legacy v1) | **PASS** — `10/10` verification suites passed (`13s`) | After `server/secrets.js` & loopback hardening |
| `npm run build` (legacy client) | **PASS** — `tsc -b && vite build` (`25.17s`) | Built cleanly |
| `node scripts/setup-env.mjs` (fresh temp dir) | **PASS** — Created `.env` with independent secrets; refused overwrite (`exit 1`) | Temp dir cleaned up |
| `node tests/http-v2.mjs` | **PASS** — `12/12` checks | RBAC, Pune Hindi search, catalog publisher, contention, promos, referrals, PDF bytes, group pay, analytics separation |
| `node tests/provider-contract.mjs` | **PASS** — All checks (`exit 0`, `26s`) | Local HTTP mock Razorpay `TEST` mode: 5-verify + webhook race → 1 ticket, raw-byte tamper `401`, amount mismatch `400`, duplicate ignored, late failure ignored, refund webhook, late capture after reallocation |
| `node tests/benchmark_v2.mjs` | **PASS** — Events `166.9 rps` (p95 `82.99ms`), Seats `404.5 rps` (p95 `31.79ms`), 25-req race: `1` win / `24` `409` / `0` errors / `51.12ms` | Isolated local H2 PostgreSQL mode only |
| `python tests/staff.py` | **PASS** — Zero console errors, zero overflow at `390`, `768`, `1440` px | Run against standalone Next.js server after `lg:` Navbar fix |
| `python tests/browser.py` | **PASS** — Zero console errors, zero overflow/broken images at `390`, `768`, `1440` px | Verified Aarav Pune Kaguya booking, hold/countdown/release, DEMO checkout, QR, PDF `%PDF-1.4`, The Last Raga fresh group checkout, cancel/refund & expired-session recovery |
| `docker compose --profile monitoring config -q` | **BLOCKED** | `docker` binary is not installed on this Windows host |
| `python tests/postgres.py` | **BLOCKED** | Requires isolated disposable PostgreSQL + Redis (`BMS_DISPOSABLE_DATABASE=yes`, `BMS_TEST_DSN`) |

## 4. Known Warnings, Unresolved Risks & External Prerequisites
1. **Live infrastructure not yet verified on this host**: PostgreSQL (`V4` on real PG16), Redis Lua multi-lock + `InventoryRelay` pub/sub across replicas, Apache Kafka outbox/DLQ, Razorpay Test Mode sandbox transaction + real webhook delivery, TMDB v3 sync, authenticated STARTTLS SMTP, and Docker container runtime all require external services or credentials (`docs/DEPLOYMENT.md` §10).
2. **Test-scope `org.json` warning**: Maven logs duplicate `org.json.JSONObject` between `org.json:json:20231013` and Spring Boot test's `android-json` during unit tests only (`android-json` is test-scoped). Runtime JAR uses `org.json:json:20231013`.
3. **ESLint hook warnings**: 9 non-blocking `react-hooks/exhaustive-deps` warnings remain in client pages.
4. **Fraud & pricing ML models**: Trained on synthetic datasets for advisory risk indicators and organizer-approved pricing proposals only; no automated bans or verified real-world accuracy claims are made.
5. **No default production admin password**: Operator must register a real account and run the single SQL role promotion in `docs/DEPLOYMENT.md` §4.
6. **Live payments remain disabled (`PAYMENTS_LIVE=false`)** until formal sandbox testing, KYC, backup rehearsal, and explicit operator approval.

## 5. Recommended Next Action
1. Run `docker compose --profile monitoring config -q` and `docker compose up -d --build` on a host with Docker Engine (or connect managed Supabase PostgreSQL, Upstash Redis, and Aiven/Confluent Kafka via `.env`).
2. Run `infra/postgres/preflight_duplicates.sql` on staging PostgreSQL and execute `tests/postgres.py` against a disposable DB/Redis pair.
3. Configure Razorpay `rzp_test_*` keys (`PAYMENTS_LIVE=false`) and execute one end-to-end ₹1 test checkout, webhook delivery, PDF download, cancellation, and refund before considering any live cutover.
