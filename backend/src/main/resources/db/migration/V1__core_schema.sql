CREATE TABLE app_users (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'USER',
    city VARCHAR(80) NOT NULL DEFAULT 'Mumbai',
    preferred_genres TEXT NOT NULL DEFAULT '[]',
    preferred_languages TEXT NOT NULL DEFAULT '[]',
    budget_tier VARCHAR(32) NOT NULL DEFAULT 'mid',
    avatar_color VARCHAR(16) NOT NULL DEFAULT '#7c3aed',
    persona_label VARCHAR(120),
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE venues (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    city VARCHAR(80) NOT NULL,
    area VARCHAR(120) NOT NULL,
    address VARCHAR(255) NOT NULL,
    venue_type VARCHAR(32) NOT NULL,
    total_rows INTEGER NOT NULL,
    total_cols INTEGER NOT NULL,
    aisle_after_cols VARCHAR(64) NOT NULL DEFAULT '[]',
    stage_label VARCHAR(120) NOT NULL DEFAULT 'SCREEN / STAGE'
);

CREATE TABLE events (
    id VARCHAR(64) PRIMARY KEY,
    slug VARCHAR(120) NOT NULL UNIQUE,
    title VARCHAR(180) NOT NULL,
    subtitle VARCHAR(255) NOT NULL DEFAULT '',
    category VARCHAR(32) NOT NULL,
    genres TEXT NOT NULL DEFAULT '[]',
    language VARCHAR(48) NOT NULL DEFAULT 'English',
    formats TEXT NOT NULL DEFAULT '[]',
    duration_mins INTEGER NOT NULL,
    certificate VARCHAR(16) NOT NULL DEFAULT 'UA',
    rating DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    vote_count INTEGER NOT NULL DEFAULT 0,
    popularity_score DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    base_price INTEGER NOT NULL,
    max_price INTEGER NOT NULL,
    poster_url VARCHAR(255) NOT NULL,
    accent_color VARCHAR(16) NOT NULL DEFAULT '#7c3aed',
    description TEXT NOT NULL,
    director_or_artist VARCHAR(160) NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    cities TEXT NOT NULL DEFAULT '[]',
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE showtimes (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    venue_id VARCHAR(64) NOT NULL REFERENCES venues(id),
    screen_name VARCHAR(80) NOT NULL,
    format VARCHAR(48) NOT NULL,
    language VARCHAR(48) NOT NULL,
    start_time TIMESTAMP NOT NULL,
    end_time TIMESTAMP NOT NULL,
    base_price INTEGER NOT NULL,
    total_seats INTEGER NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ON_SALE'
);

CREATE TABLE seats (
    id VARCHAR(96) PRIMARY KEY,
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    seat_label VARCHAR(16) NOT NULL,
    row_label VARCHAR(8) NOT NULL,
    row_index INTEGER NOT NULL,
    col_index INTEGER NOT NULL,
    zone VARCHAR(48) NOT NULL,
    price INTEGER NOT NULL,
    seat_type VARCHAR(32) NOT NULL DEFAULT 'standard',
    is_aisle BOOLEAN NOT NULL DEFAULT FALSE,
    is_accessible BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(24) NOT NULL DEFAULT 'AVAILABLE',
    locked_by VARCHAR(64),
    lock_token VARCHAR(96),
    lock_expires_at TIMESTAMP,
    booking_id VARCHAR(64),
    version BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT uk_seat_showtime_label UNIQUE (showtime_id, seat_label)
);

CREATE TABLE bookings (
    id VARCHAR(64) PRIMARY KEY,
    booking_ref VARCHAR(32) NOT NULL UNIQUE,
    user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    group_booking_id VARCHAR(64),
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_PAYMENT',
    subtotal INTEGER NOT NULL,
    discount INTEGER NOT NULL DEFAULT 0,
    convenience_fee INTEGER NOT NULL DEFAULT 0,
    gst_amount INTEGER NOT NULL DEFAULT 0,
    total_amount INTEGER NOT NULL,
    refunded_amount INTEGER NOT NULL DEFAULT 0,
    promo_code VARCHAR(32),
    idempotency_key VARCHAR(128) UNIQUE,
    razorpay_order_id VARCHAR(128),
    razorpay_payment_id VARCHAR(128),
    fraud_risk_score INTEGER DEFAULT 0,
    fraud_risk_category VARCHAR(24) DEFAULT 'LOW',
    failure_reason VARCHAR(255),
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL
);

CREATE TABLE tickets (
    id VARCHAR(64) PRIMARY KEY,
    booking_id VARCHAR(64) NOT NULL REFERENCES bookings(id),
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    seat_id VARCHAR(96) NOT NULL REFERENCES seats(id),
    owner_user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    seat_label VARCHAR(16) NOT NULL,
    zone VARCHAR(48) NOT NULL,
    seat_price INTEGER NOT NULL,
    ticket_code VARCHAR(64) NOT NULL UNIQUE,
    qr_payload VARCHAR(512) NOT NULL UNIQUE,
    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    version BIGINT NOT NULL DEFAULT 0,
    checked_in_at TIMESTAMP,
    transferred_at TIMESTAMP,
    cancelled_at TIMESTAMP,
    expires_at TIMESTAMP,
    refund_amount INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE payments (
    id VARCHAR(64) PRIMARY KEY,
    booking_id VARCHAR(64) REFERENCES bookings(id),
    user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    amount INTEGER NOT NULL,
    refunded_amount INTEGER NOT NULL DEFAULT 0,
    currency VARCHAR(8) NOT NULL DEFAULT 'INR',
    method VARCHAR(32) NOT NULL,
    masked_instrument VARCHAR(120),
    status VARCHAR(32) NOT NULL,
    gateway_order_id VARCHAR(128),
    gateway_payment_id VARCHAR(128),
    webhook_event_id VARCHAR(128) UNIQUE,
    failure_reason VARCHAR(255),
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL
);

CREATE INDEX idx_showtimes_event ON showtimes(event_id, start_time);
CREATE INDEX idx_seats_showtime_status ON seats(showtime_id, status);
CREATE INDEX idx_bookings_user ON bookings(user_id, created_at);
CREATE INDEX idx_tickets_owner ON tickets(owner_user_id, status);
CREATE INDEX idx_tickets_booking ON tickets(booking_id);
