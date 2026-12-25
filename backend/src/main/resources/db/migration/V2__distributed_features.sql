-- Feature 1: Flash-Sale Configuration & Virtual Waiting Queue
CREATE TABLE flash_sales (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    sale_start_time TIMESTAMP NOT NULL,
    max_tickets_per_user INTEGER NOT NULL DEFAULT 2,
    total_inventory INTEGER NOT NULL,
    batch_admit_size INTEGER NOT NULL DEFAULT 15,
    admit_interval_seconds INTEGER NOT NULL DEFAULT 10,
    booking_time_limit_seconds INTEGER NOT NULL DEFAULT 300,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE waiting_queue (
    id VARCHAR(64) PRIMARY KEY,
    flash_sale_id VARCHAR(64) NOT NULL REFERENCES flash_sales(id),
    user_id VARCHAR(64) NOT NULL,
    queue_score BIGINT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'WAITING',
    admitted_at TIMESTAMP,
    expires_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT uk_waiting_queue_sale_user UNIQUE (flash_sale_id, user_id)
);

-- Feature 2: AI Fraud & Bot Detection
CREATE TABLE fraud_analysis (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64),
    booking_id VARCHAR(64),
    event_id VARCHAR(64),
    risk_score INTEGER NOT NULL,
    risk_category VARCHAR(24) NOT NULL,
    recommended_action VARCHAR(32) NOT NULL,
    supervised_probability DOUBLE PRECISION,
    anomaly_score DOUBLE PRECISION,
    indicators_json TEXT NOT NULL,
    explanation TEXT NOT NULL,
    model_version VARCHAR(64) NOT NULL,
    reviewed_by VARCHAR(64),
    resolution_status VARCHAR(32) NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE risk_assessment (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    fraud_analysis_id VARCHAR(64) REFERENCES fraud_analysis(id),
    risk_score INTEGER NOT NULL,
    risk_category VARCHAR(24) NOT NULL,
    action_taken VARCHAR(32) NOT NULL,
    restricted_until TIMESTAMP,
    created_at TIMESTAMP NOT NULL
);

-- Feature 3: Distributed Saga, Transactional Outbox, Audit & Notifications
CREATE TABLE outbox_event (
    id VARCHAR(64) PRIMARY KEY,
    aggregate_type VARCHAR(64) NOT NULL,
    aggregate_id VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    topic VARCHAR(80) NOT NULL,
    payload_json TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    retry_count INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 3,
    last_error TEXT,
    created_at TIMESTAMP NOT NULL,
    published_at TIMESTAMP
);

CREATE TABLE processed_event (
    event_id VARCHAR(64) PRIMARY KEY,
    consumer_group VARCHAR(80) NOT NULL,
    processed_at TIMESTAMP NOT NULL
);

CREATE TABLE booking_audit_log (
    id VARCHAR(64) PRIMARY KEY,
    booking_id VARCHAR(64) NOT NULL,
    step_name VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    details TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE notification_event (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    channel VARCHAR(32) NOT NULL DEFAULT 'IN_APP',
    subject VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'DISPATCHED',
    created_at TIMESTAMP NOT NULL
);

-- Feature 4: AI Dynamic Pricing (Organizer-Approved!)
CREATE TABLE pricing_recommendation (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    current_price INTEGER NOT NULL,
    recommended_price INTEGER NOT NULL,
    price_change_pct DOUBLE PRECISION NOT NULL,
    predicted_demand_score INTEGER NOT NULL,
    demand_classification VARCHAR(24) NOT NULL,
    estimated_revenue_base INTEGER NOT NULL,
    estimated_revenue_recommended INTEGER NOT NULL,
    trend_json TEXT NOT NULL,
    rationale TEXT NOT NULL,
    model_version VARCHAR(64) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING_APPROVAL',
    reviewed_by VARCHAR(64),
    reviewed_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE price_history (
    id VARCHAR(64) PRIMARY KEY,
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    previous_price INTEGER NOT NULL,
    new_price INTEGER NOT NULL,
    reason VARCHAR(255) NOT NULL,
    approved_by VARCHAR(64) NOT NULL,
    pricing_recommendation_id VARCHAR(64),
    created_at TIMESTAMP NOT NULL
);

-- Feature 7: Ticket Transfers & Check-In History
CREATE TABLE ticket_transfer (
    id VARCHAR(64) PRIMARY KEY,
    ticket_id VARCHAR(64) NOT NULL REFERENCES tickets(id),
    from_user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    to_user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    previous_qr_payload VARCHAR(512) NOT NULL,
    new_qr_payload VARCHAR(512) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED',
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE ticket_check_in (
    id VARCHAR(64) PRIMARY KEY,
    ticket_id VARCHAR(64) NOT NULL REFERENCES tickets(id),
    verified_by VARCHAR(64) NOT NULL,
    gate_name VARCHAR(64) NOT NULL DEFAULT 'Gate A',
    result VARCHAR(32) NOT NULL,
    details VARCHAR(255),
    checked_in_at TIMESTAMP NOT NULL
);

-- Feature 8: Intelligent Waitlist
CREATE TABLE waitlist_entry (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    requested_seats INTEGER NOT NULL DEFAULT 1,
    priority_score BIGINT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'WAITING',
    offered_seat_ids TEXT,
    offer_expires_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    CONSTRAINT uk_waitlist_showtime_user UNIQUE (showtime_id, user_id)
);

-- Feature 9: Collaborative Group Booking
CREATE TABLE group_booking (
    id VARCHAR(64) PRIMARY KEY,
    invite_code VARCHAR(32) NOT NULL UNIQUE,
    showtime_id VARCHAR(64) NOT NULL REFERENCES showtimes(id),
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    organizer_user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    title VARCHAR(160) NOT NULL,
    max_members INTEGER NOT NULL DEFAULT 6,
    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE group_member (
    id VARCHAR(64) PRIMARY KEY,
    group_booking_id VARCHAR(64) NOT NULL REFERENCES group_booking(id),
    user_id VARCHAR(64) NOT NULL REFERENCES app_users(id),
    display_name VARCHAR(120) NOT NULL,
    selected_seat_ids TEXT NOT NULL DEFAULT '[]',
    selected_seat_labels TEXT NOT NULL DEFAULT '[]',
    share_amount INTEGER NOT NULL DEFAULT 0,
    payment_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    booking_id VARCHAR(64),
    joined_at TIMESTAMP NOT NULL,
    CONSTRAINT uk_group_member UNIQUE (group_booking_id, user_id)
);

-- Observability Metric Snapshots
CREATE TABLE system_metric (
    id VARCHAR(64) PRIMARY KEY,
    metric_name VARCHAR(80) NOT NULL,
    metric_value DOUBLE PRECISION NOT NULL,
    tags_json TEXT,
    recorded_at TIMESTAMP NOT NULL
);

CREATE INDEX idx_waiting_queue_sale ON waiting_queue(flash_sale_id, status, queue_score);
CREATE INDEX idx_outbox_status ON outbox_event(status, created_at);
CREATE INDEX idx_fraud_created ON fraud_analysis(risk_category, created_at);
CREATE INDEX idx_waitlist_showtime ON waitlist_entry(showtime_id, status, priority_score);
CREATE INDEX idx_group_invite ON group_booking(invite_code);
CREATE INDEX idx_pricing_status ON pricing_recommendation(status, created_at);
