# BookMySeat AI — Staging & Production Deployment Runbook

> **Important:** No live charges, cloud deployments, or external messages are performed automatically by this repository. Follow every gate below with explicit operator approval.

## 1. Prerequisites & Environment Generation
1. Generate a private `.env` with independent CSPRNG secrets (`JWT_SECRET`, `QR_SECRET`, `METRICS_TOKEN`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `GRAFANA_PASSWORD`):
   ```powershell
   node scripts/setup-env.mjs
   ```
   The script refuses to overwrite an existing `.env`.
2. Review `.env`:
   - Set `APP_ORIGINS` to your exact HTTPS origins (comma-separated, never `*`).
   - Keep `TRUST_PROXY_HEADERS=false` unless traffic flows strictly through the configured Caddy/load-balancer proxy (`infra/caddy/Caddyfile`).
   - Keep `PAYMENTS_LIVE=false` during staging.
   - Leave `RAZORPAY_*` blank for `DISABLED` payment mode, or supply all three matching `rzp_test_*` keys with an independent `RAZORPAY_WEBHOOK_SECRET` for `TEST` mode.
   - Leave `EMAIL_ENABLED=false` unless authenticated STARTTLS SMTP credentials (`SPRING_MAIL_*` + `MAIL_FROM`) are ready.
3. For Prometheus scraping in production, write `METRICS_TOKEN` into a restricted file mounted read-only at `/etc/prometheus/metrics_token` (0400).

## 2. Database Backup, Preflight & Migration Safety
1. Take a PostgreSQL backup before applying migrations:
   ```bash
   pg_dump "$SPRING_DATASOURCE_URL" --format=custom -f "backup_$(date +%Y%m%d_%H%M).dump"
   ```
2. Rehearse restore into a disposable database:
   ```bash
   createdb bookmyseat_restore_test
   pg_restore --clean --if-exists -d bookmyseat_restore_test backup_*.dump
   ```
3. Run the read-only duplicate-identifier preflight before applying `V4__checkout_and_discovery.sql`:
   ```bash
   psql "$SPRING_DATASOURCE_URL" -f infra/postgres/preflight_duplicates.sql
   ```
   Resolve any reported duplicate `gateway_order_id`, `gateway_payment_id`, or `refund_id` records manually before running Flyway. Never delete or reclassify historical rows silently.
4. Migrations `V1`, `V2`, and `V3` are preserved intact; `V4__checkout_and_discovery.sql` applies forward automatically at Spring Boot startup (`spring.flyway.enabled=true`).

## 3. Starting Services (Docker Compose)
```bash
docker compose --profile monitoring config -q
docker compose up -d --build
# Optional monitoring stack (Prometheus, Grafana, OTel Collector):
docker compose --profile monitoring up -d
```
Verify readiness:
```bash
curl -fsS http://127.0.0.1:8080/actuator/health/readiness
curl -fsS http://127.0.0.1:8000/health
curl -fsS http://127.0.0.1:3000/ | head -n 5
```
Host ports are bound to `127.0.0.1` only. Place `infra/caddy/Caddyfile` in front for HTTPS termination, WebSocket `/ws/live` proxying, and blocking public `/actuator/*` access.

## 4. First Administrator Bootstrap (No Default Password)
`DataSeeder` never runs in `prod` or `cloud`, and demo endpoints/fixture logins are disabled.
1. Register your operator account via `POST /api/v1/auth/register` with a strong passphrase (10+ characters, <=72 UTF-8 bytes).
2. Promote that single trusted email via parameterized SQL as the database owner:
   ```sql
   UPDATE app_users SET role = 'ADMIN' WHERE lower(email) = lower('operator@yourdomain.example');
   ```
3. Sign out and sign back in; `JwtAuthFilter` reloads current roles server-side on every request.

## 5. Publishing Initial Catalog Inventory
Use `POST /api/v1/admin/catalog` with an `ADMIN` bearer token to atomically create a venue, event, future showtime, and Standard seat grid (1–26 rows, 2–12 columns). Use local `/posters/*.svg|jpg|png|webp` artwork paths only.

## 6. Secret Rotation
- Rotate `JWT_SECRET` (invalidates active 1-hour sessions cleanly).
- Rotate `QR_SECRET` only during a scheduled maintenance window (re-signing active tickets invalidates older printed QRs).
- Rotate `RAZORPAY_WEBHOOK_SECRET` in both Razorpay Dashboard and `.env` together, and verify `payment_events` deduplication.
- Rotate `METRICS_TOKEN` in both backend and Prometheus credentials file.

## 7. Payment Gateway Verification (Staging Sandbox First)
1. Configure `RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET`, independent `RAZORPAY_WEBHOOK_SECRET`, and `PAYMENTS_LIVE=false`.
2. Register `https://<domain>/api/v1/payments/webhook` in Razorpay Dashboard for `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`.
3. Complete a ₹1 test transaction end-to-end: confirm checkout signature verification, server-side `GET /v1/payments/{id}` match, webhook deduplication, PDF pass download (`TEST SANDBOX` badge), cancellation, and test refund completion.
4. Only after formal merchant KYC, legal sign-off, backup confirmation, and rollback drill should an operator flip `PAYMENTS_LIVE=true` with matching `rzp_live_*` credentials.

## 8. Rollback Procedure
1. Keep the previous Docker image tag or JAR artifact.
2. Disable new payments by clearing `RAZORPAY_*` (`DISABLED` mode) while keeping reads active if a payment issue occurs.
3. Restore the previous application container tag. Forward schema changes in `V4` are additive (nullable columns and new tables), allowing safe rollback of application code without dropping data.
4. For destructive incidents, restore the pre-release `pg_dump` backup into a clean instance and switch DNS/proxy after reconciliation.

## 9. Reusing a Private Legacy v1 SQLite Copy
The legacy Express app (`server/` + `client/` on port `3001`) uses separate identities, inventory, and simulated payments. When copying `server/data/bookmyseat.db` to another machine or backup location, stop the server first OR copy the database together with all matching SQLite sidecars (`bookmyseat.db-wal` and `bookmyseat.db-shm`) so committed transactions are not lost. Override the path with `BOOKMYSEAT_DB_PATH`. Never commit or package `*.db*` files.

## 10. Pending External Checks (Requires Real Cloud/Sandbox Credentials)
- Live PostgreSQL (`Supabase` / Docker `pgvector:pg16`) migration + `tests/postgres.py` 20-way contention test
- Live Redis TLS (`Upstash` / Docker `redis:7.4`) atomic multi-lock + pub/sub `InventoryRelay` across replicas
- Live Kafka (`Aiven` / `Confluent` / Docker `kafka:3.9`) transactional outbox + idempotent consumer DLQ replay
- Razorpay Test Mode sandbox transaction + real webhook signature delivery + refund settlement
- Authenticated STARTTLS SMTP post-commit email delivery
- TMDB v3 live catalog sync (`POST /api/v1/integrations/tmdb/sync`)
- Docker Compose container runtime validation (`docker compose --profile monitoring up -d`) — blocked on hosts without Docker Engine
