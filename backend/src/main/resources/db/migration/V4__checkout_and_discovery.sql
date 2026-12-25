-- V4__checkout_and_discovery.sql
-- Forward migration preserving V1, V2, and V3 byte-for-byte intact.
-- Adds checkout hold binding, payment event dedup, unique gateway identifiers,
-- saved events, reviews (1 per member per event), referrals, refund workflow columns, and perf indexes.

ALTER TABLE bookings ADD COLUMN held_ids TEXT;
ALTER TABLE bookings ADD COLUMN hold_until TIMESTAMP;
ALTER TABLE bookings ADD COLUMN provider_mode VARCHAR(24) NOT NULL DEFAULT 'LEGACY';
ALTER TABLE bookings ADD COLUMN refund_status VARCHAR(24);
ALTER TABLE bookings ADD COLUMN refund_claimed_at TIMESTAMP;

ALTER TABLE payments ADD COLUMN refund_id VARCHAR(128);
ALTER TABLE payments ADD COLUMN provider_mode VARCHAR(24) NOT NULL DEFAULT 'LEGACY';
ALTER TABLE payments ADD COLUMN refund_status VARCHAR(24);

CREATE UNIQUE INDEX idx_payments_gateway_order ON payments(gateway_order_id);
CREATE UNIQUE INDEX idx_payments_gateway_payment ON payments(gateway_payment_id);
CREATE UNIQUE INDEX idx_payments_refund_id ON payments(refund_id);

ALTER TABLE app_users ADD COLUMN referral_code VARCHAR(32);

CREATE TABLE payment_events (
    provider_event_id VARCHAR(128) PRIMARY KEY,
    provider VARCHAR(32) NOT NULL DEFAULT 'RAZORPAY',
    event_type VARCHAR(64) NOT NULL,
    order_id VARCHAR(128),
    payment_id VARCHAR(128),
    payload_hash VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PROCESSED',
    details TEXT,
    received_at TIMESTAMP NOT NULL
);

CREATE TABLE saved_events (
    user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    created_at TIMESTAMP NOT NULL,
    PRIMARY KEY (user_id, event_id)
);

CREATE TABLE reviews (
    user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    rating INTEGER NOT NULL,
    comment VARCHAR(1200) NOT NULL,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    PRIMARY KEY (user_id, event_id),
    CONSTRAINT chk_reviews_rating CHECK (rating >= 1 AND rating <= 5)
);

CREATE TABLE referrals (
    id VARCHAR(64) PRIMARY KEY,
    referrer_user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    referred_user_id VARCHAR(64) NOT NULL UNIQUE REFERENCES app_users(id),
    referral_code VARCHAR(32) NOT NULL,
    qualified BOOLEAN NOT NULL DEFAULT FALSE,
    qualified_booking_id VARCHAR(64),
    created_at TIMESTAMP NOT NULL,
    qualified_at TIMESTAMP,
    CONSTRAINT chk_referrals_no_self CHECK (referrer_user_id <> referred_user_id)
);

CREATE INDEX idx_seats_lock_expiry ON seats(status, lock_expires_at);
CREATE INDEX idx_bookings_pending_hold ON bookings(status, hold_until);
CREATE INDEX idx_bookings_showtime_status ON bookings(showtime_id, status);
CREATE INDEX idx_bookings_event_confirmed ON bookings(event_id, status, created_at);
CREATE INDEX idx_payments_user_created ON payments(user_id, created_at);
CREATE INDEX idx_audit_booking_created ON booking_audit_log(booking_id, created_at);
CREATE INDEX idx_notif_user_created ON notification_event(user_id, created_at);
CREATE INDEX idx_referrals_referrer ON referrals(referrer_user_id, qualified);
CREATE INDEX idx_reviews_event_updated ON reviews(event_id, updated_at);
CREATE INDEX idx_price_hist_show ON price_history(showtime_id, created_at);
