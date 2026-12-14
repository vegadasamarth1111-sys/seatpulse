-- SeatPulse database schema (SQLite)
-- Dates are stored as ISO-8601 UTC strings so they sort correctly.

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL,
  email          TEXT    NOT NULL COLLATE NOCASE UNIQUE,
  password_hash  TEXT    NOT NULL,
  role           TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'organizer', 'admin')),
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  token_version  INTEGER NOT NULL DEFAULT 0,
  avatar_hue     INTEGER NOT NULL DEFAULT 265,
  created_at     TEXT    NOT NULL,
  last_login_at  TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  slug           TEXT    NOT NULL UNIQUE,
  title          TEXT    NOT NULL,
  artist         TEXT    NOT NULL,
  venue          TEXT    NOT NULL,
  city           TEXT    NOT NULL,
  category       TEXT    NOT NULL,
  description    TEXT    NOT NULL DEFAULT '',
  starts_at      TEXT    NOT NULL,
  doors_at       TEXT,
  image_url      TEXT,
  status         TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  organizer_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_status_starts ON events(status, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_organizer ON events(organizer_id);

CREATE TABLE IF NOT EXISTS holds (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  token         TEXT    NOT NULL UNIQUE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id      INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  status        TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired', 'released')),
  expires_at    TEXT    NOT NULL,
  created_at    TEXT    NOT NULL,
  completed_at  TEXT
);

-- A user can only have one live hold per event.
CREATE UNIQUE INDEX IF NOT EXISTS idx_holds_one_active
  ON holds(user_id, event_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_holds_expiry ON holds(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_holds_user ON holds(user_id, created_at);

CREATE TABLE IF NOT EXISTS bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  reference       TEXT    NOT NULL UNIQUE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_id        INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  hold_id         INTEGER UNIQUE REFERENCES holds(id) ON DELETE SET NULL,
  subtotal_cents  INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  fee_cents       INTEGER NOT NULL CHECK (fee_cents >= 0),
  total_cents     INTEGER NOT NULL CHECK (total_cents >= 0),
  status          TEXT    NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled', 'refunded')),
  payment_brand   TEXT,
  card_last4      TEXT,
  created_at      TEXT    NOT NULL,
  cancelled_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_event ON bookings(event_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

CREATE TABLE IF NOT EXISTS seats (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id       INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  section        TEXT    NOT NULL,
  section_order  INTEGER NOT NULL DEFAULT 0,
  row_label      TEXT    NOT NULL,
  row_index      INTEGER NOT NULL DEFAULT 0,
  seat_number    INTEGER NOT NULL,
  label          TEXT    NOT NULL,
  category       TEXT    NOT NULL,
  price_cents    INTEGER NOT NULL CHECK (price_cents >= 0),
  status         TEXT    NOT NULL DEFAULT 'available'
                 CHECK (status IN ('available', 'held', 'sold', 'blocked')),
  hold_id        INTEGER REFERENCES holds(id) ON DELETE SET NULL,
  booking_id     INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  UNIQUE (event_id, section, row_label, seat_number),
  CHECK (
    (status = 'available' AND hold_id IS NULL AND booking_id IS NULL) OR
    (status = 'blocked'   AND hold_id IS NULL AND booking_id IS NULL) OR
    (status = 'held'      AND hold_id IS NOT NULL AND booking_id IS NULL) OR
    (status = 'sold'      AND booking_id IS NOT NULL AND hold_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_seats_event_section ON seats(event_id, section, section_order, row_index, seat_number);
CREATE INDEX IF NOT EXISTS idx_seats_event_status ON seats(event_id, status);
CREATE INDEX IF NOT EXISTS idx_seats_hold ON seats(hold_id);
CREATE INDEX IF NOT EXISTS idx_seats_booking ON seats(booking_id);

CREATE TABLE IF NOT EXISTS payments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id      INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount_cents    INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('paid', 'refunded', 'failed')),
  provider        TEXT    NOT NULL DEFAULT 'sandbox',
  provider_ref    TEXT,
  card_brand      TEXT,
  card_last4      TEXT,
  created_at      TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);

CREATE TABLE IF NOT EXISTS password_resets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT    NOT NULL UNIQUE,
  expires_at  TEXT    NOT NULL,
  used_at     TEXT,
  created_at  TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
