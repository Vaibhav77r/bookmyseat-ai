-- Preflight duplicate identifier checks before applying V4__checkout_and_discovery.sql
-- Run read-only on PostgreSQL before upgrading an existing production database.
-- Do NOT delete or reclassify conflicting rows automatically; reconcile them first.

SELECT 'duplicate_gateway_order_id' AS check_name, gateway_order_id, COUNT(*) AS cnt
FROM payments
WHERE gateway_order_id IS NOT NULL
GROUP BY gateway_order_id
HAVING COUNT(*) > 1;

SELECT 'duplicate_gateway_payment_id' AS check_name, gateway_payment_id, COUNT(*) AS cnt
FROM payments
WHERE gateway_payment_id IS NOT NULL
GROUP BY gateway_payment_id
HAVING COUNT(*) > 1;

SELECT 'duplicate_webhook_event_id' AS check_name, webhook_event_id, COUNT(*) AS cnt
FROM payments
WHERE webhook_event_id IS NOT NULL
GROUP BY webhook_event_id
HAVING COUNT(*) > 1;

SELECT 'duplicate_booking_idempotency_key' AS check_name, idempotency_key, COUNT(*) AS cnt
FROM bookings
WHERE idempotency_key IS NOT NULL
GROUP BY idempotency_key
HAVING COUNT(*) > 1;

SELECT 'duplicate_seat_label' AS check_name, showtime_id, seat_label, COUNT(*) AS cnt
FROM seats
GROUP BY showtime_id, seat_label
HAVING COUNT(*) > 1;
