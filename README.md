<<<<<<< HEAD
# bookmyseat-ai
=======
# BookMySeat AI — Distributed Entertainment Ticketing Platform

BookMySeat AI is a production-hardened ticketing platform for movies, concerts, sports, comedy, and theatre.

## Architecture (Dual-Stack Preserved)

| Path | Role | Default Port |
|---|---|---|
| `backend/` | **Primary API**: Java 21, Spring Boot `4.1.4`, Spring Security, JPA/Flyway (`V1`–`V4`), HikariCP, Actuator/Micrometer, Resilience4j, ZXing QR, Pure-Java PDF 1.4, Razorpay Standard Checkout (`DEMO` / `DISABLED` / `TEST` / `LIVE`) | `8080` |
| `frontend/` | **Primary UI**: Next.js `15.5.31` (standalone), React 19, TypeScript, Tailwind CSS (dark cinema palette), bundled Inter Variable & Space Grotesk Variable, TanStack Query, Zustand | `3000` |
| `ai-service/` | **Optional ML Service**: Python 3.12, FastAPI, scikit-learn (recommendations, demand/pricing elasticity, explainable fraud ensemble) with Resilience4j Java fallbacks | `8000` |
| `server/` & `client/` | **Legacy Local Reference**: Express + `node:sqlite` + Vite app (loopback-only; separate identities, inventory, and clearly labeled simulated payments) | `3001` |
| `infra/`, `scripts/`, `tests/`, `docs/` | Docker Compose, Caddy HTTPS example, Prometheus/Grafana/OTel configs, secret generator, automated QA suites, runbooks & report | — |

## Quick Start — Primary v2 Stack (Windows PowerShell, Separate Terminals)

### Prerequisites
- Java 21 LTS, Apache Maven 3.9+
- Node.js 22+ (tested on Node 25.6.0 on this host) & npm
- Python 3.12+

### Build (from project root `d:\BookMySeat`)
```powershell
java -version
mvn -v
node -v
mvn -f backend/pom.xml clean verify
npm --prefix frontend ci --legacy-peer-deps
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend audit --omit=dev
```

### Terminal 1 — Spring Boot API (`local` profile, H2 PostgreSQL mode + `DEMO` payments)
```powershell
java -jar backend/target/bookmyseat-backend-2.0.0.jar --spring.profiles.active=local
```
Readiness probe: `http://127.0.0.1:8080/actuator/health/readiness`  
Swagger UI (local profile only): `http://127.0.0.1:8080/swagger-ui.html`

### Terminal 2 — Next.js Frontend
```powershell
npm --prefix frontend start
```
Open: `http://localhost:3000`

### Terminal 3 — Python FastAPI ML Service (Optional)
```powershell
py -3.12 -m venv ai-service\.venv
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt -r tests/requirements.txt
.\ai-service\.venv\Scripts\python.exe -m uvicorn app:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

> **Note:** If ports `8000` or `8080` are already occupied on your host, pass `--server.port=8085`, `--port 8010`, and rebuild `frontend/` with `$env:NEXT_PUBLIC_API_URL='http://127.0.0.1:8085'`, `$env:API_INTERNAL_URL='http://127.0.0.1:8085'`, `$env:NEXT_PUBLIC_WS_URL='ws://127.0.0.1:8085/ws/live'`.

### Local Sandbox Accounts (`local` profile only — disabled in `prod`)
Click **Sign in** in the header to pick an explicit sandbox account (zero automatic logins):
- **Customer (`USER`)**: `aarav@bookmyseat.ai` (Pune), `priya@bookmyseat.ai` (Bengaluru), `rohan@bookmyseat.ai` (Delhi)
- **Venue Staff (`ORGANIZER`)**: `staff@bookmyseat.ai`
- **Administrator (`ADMIN`)**: `organizer@bookmyseat.ai`

*(Password for local fixture sign-in: `DemoPass!2026`. Fixture accounts and demo endpoints are disabled when `prod` or `cloud` profile is active.)*

## Legacy Reference App (`server/` & `client/` on port `3001`)
```powershell
npm --prefix server ci
npm --prefix client ci
npm run build
npm test
npm start
```
The legacy app uses separate identities, inventory, simulated payments, and SQLite database (`server/data/bookmyseat.db`). To reuse a private SQLite copy, stop the server or copy `bookmyseat.db` together with its `-wal` and `-shm` sidecars; override the path with `BOOKMYSEAT_DB_PATH`. Per-installation random secrets are stored outside the repository under `%USERPROFILE%\.bookmyseat-ai-legacy-secrets.json` (overridable via `BOOKMYSEAT_AUTH_SECRET` and `BOOKMYSEAT_QR_SECRET`).

## Verification Suites
```powershell
# Python ML service unit tests
$env:PYTHONPATH='ai-service'
.\ai-service\.venv\Scripts\python.exe -m pytest ai-service/tests -q

# Live HTTP v2 suite (against running local Spring Boot backend)
node tests/http-v2.mjs

# Isolated Razorpay TEST-mode provider contract suite (local HTTP mock only — no real money)
node tests/provider-contract.mjs

# Isolated 25-request same-seat race & latency check
node tests/benchmark_v2.mjs

# Playwright Chromium browser suites (requires: python -m playwright install chromium)
.\ai-service\.venv\Scripts\python.exe tests/browser.py
.\ai-service\.venv\Scripts\python.exe tests/staff.py

# Disposable PostgreSQL + Redis 20-way race (ONLY against an isolated disposable DB)
# $env:BMS_DISPOSABLE_DATABASE='yes'; $env:BMS_TEST_DSN='postgresql://...'; python tests/postgres.py
```

## Documentation
- [Audit & Status Matrix](docs/AUDIT.md)
- [Engineering Report](docs/BookMySeat-Engineering-Report.md)
- [Saga, Hold Binding & Outbox Architecture](docs/ARCHITECTURE_SAGA.md)
- [Benchmarks (Measured Local Results)](docs/BENCHMARKS.md)
- [Staging & Production Deployment Runbook](docs/DEPLOYMENT.md)
>>>>>>> 99cf350 (Initial commit - BookMySeat AI)
