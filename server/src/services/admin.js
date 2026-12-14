import { config } from '../config.js';
import { getDb, transaction } from '../db.js';
import { ApiError, conflict, notFound, nowIso, randomToken, slugify } from '../utils.js';
import { canManageEvent } from '../middleware/auth.js';
import { mapEventSummary, sectionsForEvent } from './events.js';
import { feeForSubtotal, releaseHoldsForUser } from './holds.js';
import { publishSeats } from './live.js';
import { publicUser } from '../utils.js';

function scopeFor(user, alias = 'e') {
  if (user.role === 'admin') return { sql: '', params: [] };
  return { sql: ` AND ${alias}.organizer_id = ?`, params: [user.id] };
}

function eventCounts(db, eventId) {
  return db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN status = 'held' THEN 1 ELSE 0 END) AS held,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS sold
       FROM seats WHERE event_id = ?`,
    )
    .get(eventId);
}

function rowLabel(index) {
  let label = '';
  let n = index + 1;
  while (n > 0) {
    n -= 1;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label;
}

export function statsFor(user) {
  const db = getDb();
  const now = nowIso();
  const scope = scopeFor(user);
  const params = [...scope.params];

  const eventTotals = db
    .prepare(`SELECT COUNT(*) AS total FROM events e WHERE 1 = 1${scope.sql}`)
    .get(...params);
  const published = db
    .prepare(`SELECT COUNT(*) AS total FROM events e WHERE e.status = 'published' AND e.starts_at > ?${scope.sql}`)
    .get(now, ...params);
  const seatTotals = db
    .prepare(
      `SELECT
        SUM(CASE WHEN s.status = 'sold' THEN 1 ELSE 0 END) AS sold,
        SUM(CASE WHEN s.status = 'held' THEN 1 ELSE 0 END) AS held
       FROM seats s JOIN events e ON e.id = s.event_id WHERE 1 = 1${scope.sql}`,
    )
    .get(...params);
  const bookingTotals = db
    .prepare(
      `SELECT COUNT(*) AS bookings, COALESCE(SUM(b.total_cents), 0) AS revenue
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.status = 'confirmed'${scope.sql}`,
    )
    .get(...params);
  const activeHolds = db
    .prepare(
      `SELECT COUNT(*) AS total FROM holds h JOIN events e ON e.id = h.event_id
       WHERE h.status = 'active' AND h.expires_at > ?${scope.sql}`,
    )
    .get(now, ...params);
  const today = now.slice(0, 10);
  const todayStats = db
    .prepare(
      `SELECT COUNT(*) AS bookings, COALESCE(SUM(b.total_cents), 0) AS revenue
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.status = 'confirmed' AND substr(b.created_at, 1, 10) = ?${scope.sql}`,
    )
    .get(today, ...params);

  const userCount = user.role === 'admin'
    ? db.prepare('SELECT COUNT(*) AS total FROM users').get().total
    : db
        .prepare(
          `SELECT COUNT(DISTINCT b.user_id) AS total FROM bookings b
           JOIN events e ON e.id = b.event_id WHERE b.status = 'confirmed'${scope.sql}`,
        )
        .get(...params).total;

  const seriesStart = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const seriesRows = db
    .prepare(
      `SELECT substr(b.created_at, 1, 10) AS day, COUNT(*) AS bookings,
              COALESCE(SUM(b.total_cents), 0) AS revenue
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.status = 'confirmed' AND substr(b.created_at, 1, 10) >= ?${scope.sql}
       GROUP BY day ORDER BY day`,
    )
    .all(seriesStart, ...params);
  const byDay = new Map(seriesRows.map((row) => [row.day, row]));
  const series = [];
  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const row = byDay.get(day);
    series.push({ day, bookings: row?.bookings ?? 0, revenueCents: row?.revenue ?? 0 });
  }

  const recentBookings = db
    .prepare(
      `SELECT b.reference, b.total_cents, b.created_at, b.status,
              u.name AS user_name, u.email AS user_email,
              e.id AS event_id, e.title AS event_title, e.starts_at
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       JOIN users u ON u.id = b.user_id
       WHERE 1 = 1${scope.sql}
       ORDER BY b.created_at DESC LIMIT 6`,
    )
    .all(...params)
    .map((row) => ({
      reference: row.reference,
      totalCents: row.total_cents,
      createdAt: row.created_at,
      status: row.status,
      user: { name: row.user_name, email: row.user_email },
      event: { id: row.event_id, title: row.event_title, startsAt: row.starts_at },
    }));

  const topEvents = db
    .prepare(
      `SELECT e.id, e.slug, e.title, e.starts_at,
              (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'sold') AS sold,
              (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id) AS total,
              (SELECT COALESCE(SUM(b.total_cents), 0) FROM bookings b WHERE b.event_id = e.id AND b.status = 'confirmed') AS revenue
       FROM events e WHERE 1 = 1${scope.sql}
       ORDER BY sold DESC, e.starts_at ASC LIMIT 5`,
    )
    .all(...params)
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      startsAt: row.starts_at,
      soldSeats: row.sold,
      totalSeats: row.total,
      revenueCents: row.revenue,
    }));

  const liveHolds = db
    .prepare(
      `SELECT h.token, h.expires_at, e.title AS event_title, u.name AS user_name,
              (SELECT COUNT(*) FROM seats s WHERE s.hold_id = h.id) AS seat_count
       FROM holds h
       JOIN events e ON e.id = h.event_id
       JOIN users u ON u.id = h.user_id
       WHERE h.status = 'active' AND h.expires_at > ?${scope.sql}
       ORDER BY h.expires_at ASC LIMIT 6`,
    )
    .all(now, ...params)
    .map((row) => ({
      token: `${row.token.slice(0, 8)}…`,
      expiresAt: row.expires_at,
      eventTitle: row.event_title,
      userName: row.user_name,
      seatCount: row.seat_count,
    }));

  return {
    scope: user.role,
    counts: {
      users: userCount,
      events: eventTotals.total,
      publishedEvents: published.total,
      bookings: bookingTotals.bookings,
      ticketsSold: seatTotals.sold ?? 0,
      seatsHeld: seatTotals.held ?? 0,
      activeHolds: activeHolds.total,
    },
    revenueCents: bookingTotals.revenue,
    today: { bookings: todayStats.bookings, revenueCents: todayStats.revenue },
    series,
    recentBookings,
    topEvents,
    liveHolds,
  };
}

export function listAdminEvents(user, { q = '', status = '', page = 1, limit = 20 }) {
  const db = getDb();
  const where = ['1 = 1'];
  const params = [];
  const scope = scopeFor(user);
  if (scope.sql) {
    where.push(scope.sql.replace(/^\s*AND\s*/i, ''));
    params.push(...scope.params);
  }
  if (status) {
    where.push('e.status = ?');
    params.push(status);
  }
  if (q) {
    where.push('(e.title LIKE ? OR e.artist LIKE ? OR e.venue LIKE ? OR e.city LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const whereSql = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS total FROM events e WHERE ${whereSql}`).get(...params).total;
  const offset = (page - 1) * limit;
  const rows = db
    .prepare(
      `SELECT e.*, u.name AS organizer_name,
        (SELECT MIN(price_cents) FROM seats s WHERE s.event_id = e.id) AS price_from_cents,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id) AS total_seats,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'available') AS available_seats,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'held') AS held_seats,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'sold') AS sold_seats,
        (SELECT COALESCE(SUM(b.total_cents), 0) FROM bookings b WHERE b.event_id = e.id AND b.status = 'confirmed') AS revenue_cents
       FROM events e JOIN users u ON u.id = e.organizer_id
       WHERE ${whereSql}
       ORDER BY e.starts_at ASC LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  return {
    events: rows.map((row) => ({
      ...mapEventSummary(row),
      organizer: { id: row.organizer_id, name: row.organizer_name },
      revenueCents: row.revenue_cents,
    })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export function getAdminEvent(user, id) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT e.*, u.name AS organizer_name,
        (SELECT MIN(price_cents) FROM seats s WHERE s.event_id = e.id) AS price_from_cents,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id) AS total_seats,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'available') AS available_seats,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'held') AS held_seats,
        (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'sold') AS sold_seats,
        (SELECT COALESCE(SUM(b.total_cents), 0) FROM bookings b WHERE b.event_id = e.id AND b.status = 'confirmed') AS revenue_cents
       FROM events e JOIN users u ON u.id = e.organizer_id WHERE e.id = ?`,
    )
    .get(id);
  if (!row) throw notFound('Event not found.');
  if (!canManageEvent(user, row)) throw notFound('Event not found.');

  return {
    event: {
      ...mapEventSummary(row),
      organizer: { id: row.organizer_id, name: row.organizer_name },
      revenueCents: row.revenue_cents,
    },
    sections: sectionsForEvent(row.id),
  };
}

export function createEvent(user, input) {
  const db = getDb();
  const now = new Date();
  if (new Date(input.startsAt).getTime() <= now.getTime()) {
    throw new ApiError(400, 'The show must start in the future.', 'INVALID_START');
  }

  const totalSeats = input.sections.reduce((sum, section) => sum + section.rows * section.seatsPerRow, 0);
  if (totalSeats < 1) throw new ApiError(400, 'Add at least one seat.', 'NO_SEATS');
  if (totalSeats > config.maxSeatsPerEvent) {
    throw new ApiError(
      400,
      `An event can have at most ${config.maxSeatsPerEvent.toLocaleString('en-IN')} seats.`,
      'TOO_MANY_SEATS',
    );
  }
  const names = input.sections.map((section) => section.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) {
    throw new ApiError(400, 'Section names must be unique.', 'DUPLICATE_SECTION');
  }

  const result = transaction(() => {
    let base = slugify(input.title) || `show-${randomToken(3)}`;
    let slug = base;
    let attempt = 0;
    while (db.prepare('SELECT 1 FROM events WHERE slug = ?').get(slug)) {
      attempt += 1;
      slug = `${base}-${attempt}`;
    }

    const timestamp = nowIso();
    const created = db
      .prepare(
        `INSERT INTO events
          (slug, title, artist, venue, city, category, description, starts_at, doors_at,
           image_url, status, organizer_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        slug,
        input.title.trim(),
        input.artist.trim(),
        input.venue.trim(),
        input.city.trim(),
        input.category,
        (input.description || '').trim(),
        new Date(input.startsAt).toISOString(),
        input.doorsAt ? new Date(input.doorsAt).toISOString() : null,
        input.imageUrl?.trim() || null,
        input.status,
        user.id,
        timestamp,
        timestamp,
      );

    const eventId = Number(created.lastInsertRowid);
    const insertSeat = db.prepare(
      `INSERT INTO seats
        (event_id, section, section_order, row_label, row_index, seat_number, label, category, price_cents, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
    );

    input.sections.forEach((section, sectionIndex) => {
      for (let rowIndex = 0; rowIndex < section.rows; rowIndex += 1) {
        const labelPrefix = rowLabel(rowIndex);
        for (let seatNumber = 1; seatNumber <= section.seatsPerRow; seatNumber += 1) {
          insertSeat.run(
            eventId,
            section.name.trim(),
            sectionIndex,
            labelPrefix,
            rowIndex,
            seatNumber,
            `${labelPrefix}${seatNumber}`,
            section.category,
            section.priceCents,
          );
        }
      }
    });

    return eventId;
  });

  return getAdminEvent(user, result);
}

function cancelEventTx(event) {
  const db = getDb();
  const now = nowIso();

  const holds = db
    .prepare("SELECT id FROM holds WHERE event_id = ? AND status = 'active'")
    .all(event.id);
  const seatChanges = [];
  for (const hold of holds) {
    const seats = db
      .prepare("SELECT id FROM seats WHERE hold_id = ? AND status = 'held'")
      .all(hold.id);
    db.prepare("UPDATE seats SET status = 'available', hold_id = NULL WHERE hold_id = ? AND status = 'held'").run(
      hold.id,
    );
    db.prepare("UPDATE holds SET status = 'released' WHERE id = ?").run(hold.id);
    seatChanges.push(...seats.map((seat) => ({ id: seat.id, status: 'available' })));
  }

  const bookings = db
    .prepare("SELECT * FROM bookings WHERE event_id = ? AND status = 'confirmed'")
    .all(event.id);
  for (const booking of bookings) {
    const seats = db
      .prepare("SELECT id FROM seats WHERE booking_id = ? AND status = 'sold'")
      .all(booking.id);
    db.prepare("UPDATE seats SET status = 'blocked', booking_id = NULL WHERE booking_id = ? AND status = 'sold'").run(
      booking.id,
    );
    db.prepare("UPDATE bookings SET status = 'refunded', cancelled_at = ? WHERE id = ?").run(now, booking.id);
    db.prepare(
      `INSERT INTO payments
        (booking_id, amount_cents, status, provider, provider_ref, card_brand, card_last4, created_at)
       VALUES (?, ?, 'refunded', 'sandbox', ?, ?, ?, ?)`,
    ).run(
      booking.id,
      booking.total_cents,
      `refund_${randomToken(8)}`,
      booking.payment_brand,
      booking.card_last4,
      now,
    );
    seatChanges.push(...seats.map((seat) => ({ id: seat.id, status: 'blocked' })));
  }

  db.prepare("UPDATE events SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, event.id);
  return { seatChanges, releasedHolds: holds.length, refundedBookings: bookings.length };
}

export function updateEvent(user, id, input) {
  const db = getDb();
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (!event) throw notFound('Event not found.');
  if (!canManageEvent(user, event)) throw notFound('Event not found.');
  if (event.status === 'cancelled') {
    throw conflict('A cancelled event cannot be edited.', 'EVENT_CANCELLED');
  }
  if (input.startsAt && new Date(input.startsAt).getTime() <= Date.now()) {
    throw new ApiError(400, 'The show must start in the future.', 'INVALID_START');
  }

  const fields = [];
  const params = [];
  const map = {
    title: 'title',
    artist: 'artist',
    venue: 'venue',
    city: 'city',
    category: 'category',
    description: 'description',
    imageUrl: 'image_url',
    status: 'status',
  };
  for (const [key, column] of Object.entries(map)) {
    if (input[key] !== undefined) {
      fields.push(`${column} = ?`);
      params.push(typeof input[key] === 'string' ? input[key].trim() : input[key]);
    }
  }
  if (input.startsAt !== undefined) {
    fields.push('starts_at = ?');
    params.push(new Date(input.startsAt).toISOString());
  }
  if (input.doorsAt !== undefined) {
    fields.push('doors_at = ?');
    params.push(input.doorsAt ? new Date(input.doorsAt).toISOString() : null);
  }
  fields.push('updated_at = ?');
  params.push(nowIso());
  params.push(id);

  let cancelChanges = null;
  transaction(() => {
    if (input.status === 'cancelled') {
      cancelChanges = cancelEventTx(event);
    } else {
      db.prepare(`UPDATE events SET ${fields.join(', ')} WHERE id = ?`).run(...params);
    }
  });

  if (cancelChanges) {
    const byStatus = new Map();
    for (const seat of cancelChanges.seatChanges) {
      if (!byStatus.has(seat.status)) byStatus.set(seat.status, []);
      byStatus.get(seat.status).push(seat);
    }
    for (const [status, seats] of byStatus) publishSeats(id, seats.map((seat) => ({ ...seat, status })));
  }

  return {
    ...getAdminEvent(user, id),
    cancellation: cancelChanges
      ? { releasedHolds: cancelChanges.releasedHolds, refundedBookings: cancelChanges.refundedBookings }
      : null,
  };
}

export function deleteEvent(user, id) {
  const db = getDb();
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (!event) throw notFound('Event not found.');
  if (!canManageEvent(user, event)) throw notFound('Event not found.');

  const bookings = db.prepare('SELECT COUNT(*) AS total FROM bookings WHERE event_id = ?').get(id).total;
  if (bookings > 0) {
    throw conflict('This show has bookings, so it cannot be deleted. Cancel it instead.', 'EVENT_HAS_BOOKINGS');
  }

  transaction(() => {
    db.prepare("UPDATE holds SET status = 'released' WHERE event_id = ? AND status = 'active'").run(id);
    db.prepare('DELETE FROM events WHERE id = ?').run(id);
  });
  return { deleted: true };
}

export function listUsers({ q = '', role = '', page = 1, limit = 20 }) {
  const db = getDb();
  const where = ['1 = 1'];
  const params = [];
  if (q) {
    where.push('(u.name LIKE ? OR u.email LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  if (role) {
    where.push('u.role = ?');
    params.push(role);
  }
  const whereSql = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS total FROM users u WHERE ${whereSql}`).get(...params).total;
  const offset = (page - 1) * limit;
  const rows = db
    .prepare(
      `SELECT u.*,
        (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id AND b.status = 'confirmed') AS booking_count,
        (SELECT COALESCE(SUM(b.total_cents), 0) FROM bookings b WHERE b.user_id = u.id AND b.status = 'confirmed') AS total_spend
       FROM users u WHERE ${whereSql}
       ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  return {
    users: rows.map((row) => ({
      ...publicUser(row),
      bookingCount: row.booking_count,
      totalSpendCents: row.total_spend,
    })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export function updateUserRole(actor, targetId, input) {
  const db = getDb();
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!target) throw notFound('User not found.');
  if (Number(target.id) === Number(actor.id)) {
    throw conflict('You cannot change your own role or suspend your own account.', 'SELF_UPDATE');
  }

  if (input.role !== undefined && input.role !== target.role) {
    if (target.role === 'admin') {
      const admins = db.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1").get().total;
      if (admins <= 1) throw conflict('At least one active admin is required.', 'LAST_ADMIN');
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(input.role, target.id);
  }

  if (input.isActive !== undefined && Boolean(input.isActive) !== Boolean(target.is_active)) {
    if (!input.isActive) {
      releaseHoldsForUser(target.id);
      db.prepare('UPDATE users SET is_active = 0, token_version = token_version + 1 WHERE id = ?').run(target.id);
    } else {
      db.prepare('UPDATE users SET is_active = 1 WHERE id = ?').run(target.id);
    }
  }

  const fresh = db
    .prepare(
      `SELECT u.*,
        (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id AND b.status = 'confirmed') AS booking_count,
        (SELECT COALESCE(SUM(b.total_cents), 0) FROM bookings b WHERE b.user_id = u.id AND b.status = 'confirmed') AS total_spend
       FROM users u WHERE u.id = ?`,
    )
    .get(target.id);

  return {
    user: {
      ...publicUser(fresh),
      bookingCount: fresh.booking_count,
      totalSpendCents: fresh.total_spend,
    },
  };
}

export function activeHoldsForAdmin(user) {
  const db = getDb();
  const scope = scopeFor(user);
  return db
    .prepare(
      `SELECT h.token, h.expires_at, h.created_at, e.title AS event_title, e.slug,
              u.name AS user_name, u.email AS user_email,
              (SELECT COUNT(*) FROM seats s WHERE s.hold_id = h.id) AS seat_count,
              (SELECT COALESCE(SUM(s.price_cents), 0) FROM seats s WHERE s.hold_id = h.id) AS subtotal_cents
       FROM holds h
       JOIN events e ON e.id = h.event_id
       JOIN users u ON u.id = h.user_id
       WHERE h.status = 'active' AND h.expires_at > ?${scope.sql}
       ORDER BY h.expires_at ASC LIMIT 50`,
    )
    .all(nowIso(), ...scope.params)
    .map((row) => ({
      token: `${row.token.slice(0, 8)}…`,
      eventTitle: row.event_title,
      eventSlug: row.slug,
      user: { name: row.user_name, email: row.user_email },
      seatCount: row.seat_count,
      subtotalCents: row.subtotal_cents,
      feeCents: feeForSubtotal(row.subtotal_cents),
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));
}
