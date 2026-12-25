ALTER TABLE events ADD COLUMN external_source VARCHAR(32) NOT NULL DEFAULT 'SEED';
ALTER TABLE events ADD COLUMN external_id VARCHAR(64);
ALTER TABLE events ADD COLUMN backdrop_url VARCHAR(512);
ALTER TABLE events ADD COLUMN trailer_url VARCHAR(512);
ALTER TABLE events ADD COLUMN cast_json TEXT NOT NULL DEFAULT '[]';

CREATE UNIQUE INDEX idx_events_external ON events(external_source, external_id);

CREATE TABLE event_reviews (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id),
    author_name VARCHAR(120) NOT NULL,
    rating DOUBLE PRECISION NOT NULL,
    content TEXT NOT NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'USER',
    external_id VARCHAR(96),
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE integration_sync_log (
    id VARCHAR(64) PRIMARY KEY,
    source VARCHAR(48) NOT NULL,
    status VARCHAR(24) NOT NULL,
    items_synced INTEGER NOT NULL DEFAULT 0,
    details TEXT,
    synced_at TIMESTAMP NOT NULL
);

CREATE INDEX idx_event_reviews_event ON event_reviews(event_id, created_at);
CREATE INDEX idx_sync_log_source ON integration_sync_log(source, synced_at);
