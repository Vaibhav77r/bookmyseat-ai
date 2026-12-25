import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
export const DB_PATH = process.env.BOOKMYSEAT_DB_PATH || path.join(DATA_DIR, 'bookmyseat.db');

let _db = null;

export function getDb() {
  if (_db) return _db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  _db = new DatabaseSync(DB_PATH);
  _db.exec('PRAGMA journal_mode = WAL;');
  _db.exec('PRAGMA synchronous = NORMAL;');
  _db.exec('PRAGMA foreign_keys = ON;');
  _db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(_db);
  return _db;
}

export function closeDb() {
  if (_db) {
    _db.close();
    _db = null;
  }
}

export function runTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch (_) {
      // ignore rollback error if already rolled back
    }
    throw err;
  }
}

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      city TEXT NOT NULL DEFAULT 'Mumbai',
      preferred_genres TEXT NOT NULL DEFAULT '[]',
      preferred_languages TEXT NOT NULL DEFAULT '[]',
      preferred_formats TEXT NOT NULL DEFAULT '[]',
      budget_tier TEXT NOT NULL DEFAULT 'mid',
      avatar_color TEXT NOT NULL DEFAULT '#f43f5e',
      persona_label TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS venues (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      address TEXT NOT NULL,
      type TEXT NOT NULL,
      rows INTEGER NOT NULL,
      cols INTEGER NOT NULL,
      aisle_after_cols TEXT NOT NULL DEFAULT '[]',
      layout_config TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      genres TEXT NOT NULL DEFAULT '[]',
      language TEXT NOT NULL DEFAULT 'English',
      formats TEXT NOT NULL DEFAULT '[]',
      duration_mins INTEGER NOT NULL,
      certificate TEXT NOT NULL DEFAULT 'UA',
      rating REAL NOT NULL DEFAULT 0,
      vote_count INTEGER NOT NULL DEFAULT 0,
      popularity_score REAL NOT NULL DEFAULT 50,
      base_price INTEGER NOT NULL,
      max_price INTEGER NOT NULL,
      poster_url TEXT NOT NULL,
      accent_color TEXT NOT NULL DEFAULT '#f43f5e',
      description TEXT NOT NULL,
      director_or_artist TEXT NOT NULL,
      cast_list TEXT NOT NULL DEFAULT '[]',
      tags TEXT NOT NULL DEFAULT '[]',
      release_date TEXT NOT NULL,
      is_featured INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS showtimes (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      venue_id TEXT NOT NULL,
      screen_name TEXT NOT NULL,
      format TEXT NOT NULL,
      language TEXT NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER NOT NULL,
      price_multiplier REAL NOT NULL DEFAULT 1.0,
      total_seats INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'on_sale',
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS seats (
      id TEXT PRIMARY KEY,
      showtime_id TEXT NOT NULL,
      seat_label TEXT NOT NULL,
      row_label TEXT NOT NULL,
      row_index INTEGER NOT NULL,
      col_index INTEGER NOT NULL,
      zone TEXT NOT NULL,
      price INTEGER NOT NULL,
      seat_type TEXT NOT NULL DEFAULT 'standard',
      is_aisle INTEGER NOT NULL DEFAULT 0,
      is_accessible INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'available',
      locked_by TEXT,
      lock_session_id TEXT,
      lock_expires_at INTEGER,
      booking_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      UNIQUE(showtime_id, seat_label),
      FOREIGN KEY (showtime_id) REFERENCES showtimes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_ref TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      showtime_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      subtotal INTEGER NOT NULL,
      discount INTEGER NOT NULL DEFAULT 0,
      convenience_fee INTEGER NOT NULL DEFAULT 0,
      gst_amount INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      refunded_amount INTEGER NOT NULL DEFAULT 0,
      promo_code TEXT,
      payment_id TEXT,
      idempotency_key TEXT UNIQUE,
      attendee_name TEXT NOT NULL,
      attendee_email TEXT NOT NULL,
      attendee_phone TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (showtime_id) REFERENCES showtimes(id),
      FOREIGN KEY (event_id) REFERENCES events(id)
    );

    CREATE TABLE IF NOT EXISTS booking_tickets (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      showtime_id TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      seat_label TEXT NOT NULL,
      zone TEXT NOT NULL,
      seat_price INTEGER NOT NULL,
      ticket_code TEXT UNIQUE NOT NULL,
      qr_token TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      checked_in_at INTEGER,
      cancelled_at INTEGER,
      refund_amount INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (seat_id) REFERENCES seats(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      booking_id TEXT,
      user_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      subtotal INTEGER NOT NULL,
      discount INTEGER NOT NULL DEFAULT 0,
      fees INTEGER NOT NULL DEFAULT 0,
      tax_gst INTEGER NOT NULL DEFAULT 0,
      refunded_amount INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      method TEXT NOT NULL,
      masked_instrument TEXT NOT NULL,
      status TEXT NOT NULL,
      failure_reason TEXT,
      gateway_ref TEXT NOT NULL,
      idempotency_key TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      payment_id TEXT NOT NULL,
      ticket_ids TEXT NOT NULL,
      reason TEXT NOT NULL,
      policy_tier TEXT NOT NULL,
      refund_percent INTEGER NOT NULL,
      gross_amount INTEGER NOT NULL,
      refund_amount INTEGER NOT NULL,
      cancellation_fee INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'processed',
      gateway_refund_ref TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      user_id TEXT,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      verified_booking INTEGER NOT NULL DEFAULT 0,
      helpful_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_saved_events (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, event_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS booking_velocity_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      showtime_id TEXT NOT NULL,
      hours_before_show REAL NOT NULL,
      cumulative_booked INTEGER NOT NULL,
      total_seats INTEGER NOT NULL,
      recorded_at INTEGER NOT NULL,
      FOREIGN KEY (showtime_id) REFERENCES showtimes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      code TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      discount_type TEXT NOT NULL,
      discount_value INTEGER NOT NULL,
      max_discount INTEGER NOT NULL,
      min_amount INTEGER NOT NULL,
      category_filter TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_showtimes_event ON showtimes(event_id, start_time);
    CREATE INDEX IF NOT EXISTS idx_seats_showtime ON seats(showtime_id, status);
    CREATE INDEX IF NOT EXISTS idx_seats_lock_exp ON seats(status, lock_expires_at);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bookings_showtime ON bookings(showtime_id, status);
    CREATE INDEX IF NOT EXISTS idx_tickets_booking ON booking_tickets(booking_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_event ON reviews(event_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_velocity_showtime ON booking_velocity_snapshots(showtime_id, hours_before_show DESC);
  `);
}

export function safeJsonParse(str, fallback) {
  if (typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}
