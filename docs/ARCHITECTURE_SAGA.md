# BookMySeat AI — Distributed Saga, Hold Binding & Outbox Architecture

## 1. End-to-End Checkout & Payment Saga

```mermaid
flowchart TD
    A[User selects 1-10 seats] --> B["POST /api/v1/seats/lock (lockToken, owner)"]
    B --> C["Redis Lua Multi-Lock + DB Pessimistic Row Lock (ORDER BY id)"]
    C -->|Conflict| C1[409 Conflict — no double lock]
    C -->|Acquired| D["5-min Server Hold Expiry (lock_expires_at)"]
    D --> E["POST /api/v1/bookings (Idempotency-Key)"]
    E --> F["Short DB Tx: Verify hold binding, promo/fees, server fraud score"]
    F --> G["PENDING_PAYMENT bound to held_ids + hold_until"]
    G --> H["Outside DB Tx: Razorpay Order Creation (DEMO / TEST / LIVE)"]
    H -->|Order Failed| H1["Unbind booking, keep hold intact, return 502/503"]
    H -->|Order Ready| I["Customer completes DEMO or Razorpay Standard Checkout"]
    I --> J1["POST /api/v1/payments/verify (HMAC + GET /v1/payments/{id})"]
    I --> J2["POST /api/v1/payments/webhook (raw bytes HMAC + X-Razorpay-Event-Id)"]
    J1 --> K["Lock Booking + Seats (Pessimistic Write)"]
    J2 --> K
    K -->|Seats still held for order| L["CONFIRMED + Tickets (BMS2 HMAC QR) + Referral + Outbox + In-App Notice + Post-Commit SMTP"]
    K -->|Seats reallocated after expiry| M["REFUND_REQUIRED — keep new owner's seats intact & submit refund"]
    I -->|Decline / Failure Webhook| N["FAILED_COMPENSATED — release seats (never downgrades CONFIRMED)"]
```

## 2. Mode Matrix (`PaymentGatewayService`)
| Mode | Behavior |
|---|---|
| `DEMO` | Local profile without Razorpay keys. Explicitly labeled simulated approve/decline. Zero external funds. |
| `DISABLED` | Non-local profile without keys. Browsing works; checkout/payments fail closed (`503`). |
| `TEST` | Matching `rzp_test_*`, API secret, independent webhook secret, `PAYMENTS_LIVE=false`. Real server-side API calls. |
| `LIVE` | Production profile only, `rzp_live_*`, independent secrets, explicit `PAYMENTS_LIVE=true`. Disabled during verification. |

## 3. Hold Binding, Idempotency & Late-Capture Guarantees
- Every hold requires a fresh unpredictable `lockToken` (≥ 8 chars) and authentic owner from the server-loaded JWT principal.
- Only the hold owner with the matching `lockToken` can release unbound seats. Seats attached to a `PENDING_PAYMENT` order cannot be unlocked directly.
- Checkout, group share payment, and waitlist claims require an `Idempotency-Key` header. Retries must match `(userId, showtimeId, sorted seatIds, promoCode)`; mismatches return `409 Conflict`.
- Late `payment.failed` webhooks never downgrade `CONFIRMED`, `CANCELLED`, or `REFUNDED` bookings.
- Late `payment.captured` webhooks arriving after hold expiry and reallocation leave the new owner's seats untouched, record `CAPTURED_LATE`, and claim a full refund outside the seat transaction.

## 4. Cancellation & Refund State Machine
- Full pre-show cancellation is allowed only when the show has not started and **every** ticket for the booking remains `ACTIVE` and owned by the original purchaser.
- Transactional lock order: `Booking` (`FOR UPDATE`) → `Tickets` (`FOR UPDATE ORDER BY id`) → `Seats` (`FOR UPDATE ORDER BY id`).
- Refund states: `PENDING` → `SUBMITTED` → `PROCESSED` | `FAILED` | `MANUAL_REVIEW`. Historical `LEGACY`/`SAMPLE` rows always route to `MANUAL_REVIEW` and never trigger automated gateway refunds.
- Reward points and referral qualification reverse cleanly upon cancellation.

## 5. Outbox, Kafka & WebSocket Invalidation
- Booking confirmations, compensations, and cancellations write `outbox_event` rows inside the same ACID transaction as inventory transitions.
- `SagaOutboxService` publishes bounded batches (50 rows per tick), marks `PUBLISHED` only on broker acknowledgement, and transitions repeated failures to `DEAD_LETTER` for explicit `ADMIN` replay (`POST /api/v1/admin/outbox/{id}/replay`).
- Consumer deduplication uses `processed_event` primary keys.
- `RealtimeBroadcaster` publishes committed public inventory/pricing invalidations strictly **after commit**, relayed across instances via Redis pub/sub (`InventoryRelay`) in `prod`/`cloud`. Sensitive keys (`userId`, `email`, `lockToken`, `inviteCode`, `riskScore`) are stripped defensively before broadcast.
