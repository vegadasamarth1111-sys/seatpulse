import { config } from '../config.js';
import { getDb, transaction } from '../db.js';
import { ApiError, addSecondsIso, conflict, notFound, nowIso, randomToken } from '../utils.js';
import { publishSeats } from './live.js';

export function feeForSubtotal(subtotalCents) {
  return Math.round(subtotalCents * config.feeRate);
}

export function seatRowsForHold(holdId) {
  return getDb()
    .prepare(
      `SELECT id, section, row_label, seat_number, label, category, price_cents, status, hold_id
       FROM seats WHERE hold_id = ?
       ORDER BY section_order, row_index, seat_number`,
    )
    .all(holdId);
}

export function serializeSeats(rows) {
  return rows.map((seat) => ({
    id: seat.id,
    section: seat.section,
    row: seat.row_label,
    number: seat.seat_number,
    label: seat.label,
    category: seat.category,
    priceCents: seat.price_cents,
    status: seat.status,
  }));
}

function eventBrief(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    artist: row.artist,
    venue: row.venue,
    city: row.city,
    startsAt: row.starts_at,
    doorsAt: row.doors_at,
    imageUrl: row.image_url,
    status: row.status,
  };
}

export function serializeHold(hold, eventRow, seats, extra = {}) {
  const subtotal = seats.reduce((sum, seat) => sum + seat.price_cents, 0);
  const fee = feeForSubtotal(subtotal);
  const expiresAt = hold.expires_at;
  const secondsRemaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));

  return {
    token: hold.token,
    status: hold.status,
    createdAt: hold.created_at,
    expiresAt,
    secondsRemaining,
    serverNow: nowIso(),
    event: eventBrief(eventRow),
    seats: serializeSeats(seats),
    pricing: {
      subtotalCents: subtotal,
      feeCents: fee,
      totalCents: subtotal + fee,
      currency: 'INR',
    },
    ...extra,
  };
}

function selectHoldByToken(db, token) {
  return db.prepare('SELECT * FROM holds WHERE token = ?').get(token);
}

function seatsForHold(db, holdId) {
  return db
    .prepare(
      `SELECT id, section, row_label, seat_number, label, category, price_cents, status, hold_id
       FROM seats WHERE hold_id = ?
       ORDER BY section_order, row_index, seat_number`,
    )
    .all(holdId);
}

/**
 * Expire every hold whose deadline has passed. Must be called inside a
 * transaction. Returns per-event seat changes so the caller can broadcast.
 */
export function releaseExpiredHoldsTx(now = nowIso()) {
  const db = getDb();
  const expired = db
    .prepare("SELECT id, event_id FROM holds WHERE status = 'active' AND expires_at <= ?")
    .all(now);

  const changes = [];
  for (const hold of expired) {
    const seats = db
      .prepare('SELECT id, label FROM seats WHERE hold_id = ? AND status = \'held\'')
      .all(hold.id);
    if (seats.length > 0) {
      db.prepare("UPDATE seats SET status = 'available', hold_id = NULL WHERE hold_id = ? AND status = 'held'").run(
        hold.id,
      );
      changes.push({
        eventId: hold.event_id,
        seats: seats.map((seat) => ({ id: seat.id, status: 'available', label: seat.label })),
        holdToken: null,
      });
    }
    db.prepare("UPDATE holds SET status = 'expired' WHERE id = ? AND status = 'active'").run(hold.id);
  }
  return changes;
}

function notify(changes) {
  for (const change of changes) {
    if (change.seats?.length) publishSeats(change.eventId, change.seats);
  }
}

/**
 * Background sweep. Also called on boot so stale holds never survive a restart.
 */
export function sweepExpiredHolds() {
  const changes = transaction(() => releaseExpiredHoldsTx(nowIso()));
  notify(changes);
  return changes.reduce((sum, change) => sum + change.seats.length, 0);
}

function releaseActiveHoldTx(hold, nextStatus = 'released') {
  const db = getDb();
  const seats = db
    .prepare("SELECT id, label FROM seats WHERE hold_id = ? AND status = 'held'")
    .all(hold.id);
  db.prepare("UPDATE seats SET status = 'available', hold_id = NULL WHERE hold_id = ? AND status = 'held'").run(
    hold.id,
  );
  db.prepare('UPDATE holds SET status = ?, completed_at = CASE WHEN ? = \'completed\' THEN ? ELSE completed_at END WHERE id = ?').run(
    nextStatus,
    nextStatus,
    nowIso(),
    hold.id,
  );
  return seats.map((seat) => ({ id: seat.id, status: 'available', label: seat.label }));
}

export function createHold({ userId, eventId, seatIds }) {
  const ids = [...new Set(seatIds.map(Number))];
  if (ids.length === 0) throw new ApiError(400, 'Select at least one seat.', 'NO_SEATS');
  if (ids.length > config.maxSeatsPerHold) {
    throw new ApiError(400, `You can hold up to ${config.maxSeatsPerHold} seats at a time.`, 'TOO_MANY_SEATS');
  }
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new ApiError(400, 'One or more seats are invalid.', 'INVALID_SEAT');
  }

  const db = getDb();
  const result = transaction(() => {
    const now = nowIso();
    const sweepChanges = releaseExpiredHoldsTx(now);

    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!event) throw notFound('This event could not be found.');
    if (event.status !== 'published') {
      throw new ApiError(409, 'Tickets for this event are not on sale.', 'EVENT_NOT_ON_SALE');
    }
    if (event.starts_at <= now) {
      throw new ApiError(409, 'This event has already started.', 'EVENT_STARTED');
    }

    const activeHold = db
      .prepare("SELECT * FROM holds WHERE user_id = ? AND event_id = ? AND status = 'active'")
      .get(userId, eventId);

    const placeholders = ids.map(() => '?').join(',');
    const seats = db
      .prepare(
        `SELECT id, label, status, hold_id, price_cents FROM seats
         WHERE event_id = ? AND id IN (${placeholders})`,
      )
      .all(eventId, ...ids);

    if (seats.length !== ids.length) {
      throw new ApiError(400, 'Some of these seats do not belong to this event.', 'INVALID_SEAT');
    }

    const unavailable = seats.filter(
      (seat) => seat.status !== 'available' && !(activeHold && seat.hold_id === activeHold.id && seat.status === 'held'),
    );
    if (unavailable.length > 0) {
      throw conflict(
        unavailable.length === 1
          ? `Seat ${unavailable[0].label} was just taken. Please pick another.`
          : `${unavailable.length} selected seats were just taken. Please pick different seats.`,
        'SEATS_UNAVAILABLE',
        { seats: unavailable.map((seat) => ({ id: seat.id, label: seat.label })) },
      );
    }

    let releasedSeats = [];
    if (activeHold) {
      releasedSeats = releaseActiveHoldTx(activeHold, 'released');
    }

    const token = randomToken(24);
    const nowDate = new Date();
    const expiresAt = addSecondsIso(config.holdTtlSeconds, nowDate.getTime());
    const created = db
      .prepare(
        `INSERT INTO holds (token, user_id, event_id, status, expires_at, created_at)
         VALUES (?, ?, ?, 'active', ?, ?)`,
      )
      .run(token, userId, eventId, expiresAt, now);

    const holdId = Number(created.lastInsertRowid);
    const claim = db.prepare(
      `UPDATE seats SET status = 'held', hold_id = ?
       WHERE id = ? AND event_id = ? AND status = 'available'`,
    );

    for (const id of ids) {
      const changed = claim.run(holdId, id, eventId);
      if (Number(changed.changes) !== 1) {
        throw conflict('Another customer just grabbed one of those seats.', 'SEATS_UNAVAILABLE');
      }
    }

    const freshHold = db.prepare('SELECT * FROM holds WHERE id = ?').get(holdId);
    const heldSeats = seatsForHold(db, holdId);

    return {
      hold: serializeHold(freshHold, event, heldSeats, {
        holdTtlSeconds: config.holdTtlSeconds,
      }),
      notifications: [
        ...sweepChanges,
        ...(releasedSeats.length > 0
          ? [{ eventId: Number(eventId), seats: releasedSeats }]
          : []),
        {
          eventId: Number(eventId),
          seats: heldSeats.map((seat) => ({ id: seat.id, status: 'held', label: seat.label })),
        },
      ],
    };
  });

  notify(result.notifications);
  return result.hold;
}

export function getHoldForUser(token, userId) {
  const db = getDb();
  let hold = selectHoldByToken(db, token);
  if (!hold || hold.user_id !== userId) throw notFound('Hold not found.');

  let releasedSeats = null;
  if (hold.status === 'active' && hold.expires_at <= nowIso()) {
    transaction(() => {
      const seats = releaseActiveHoldTx(hold, 'expired');
      db.prepare("UPDATE holds SET status = 'expired' WHERE id = ?").run(hold.id);
      releasedSeats = { eventId: hold.event_id, seats };
    });
    if (releasedSeats?.seats.length) notify([releasedSeats]);
    hold = selectHoldByToken(db, token);
  }

  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(hold.event_id);
  const seats = seatsForHold(db, hold.id);
  const booking = db
    .prepare('SELECT reference FROM bookings WHERE hold_id = ?')
    .get(hold.id);

  return serializeHold(hold, event, seats, {
    holdTtlSeconds: config.holdTtlSeconds,
    expired: hold.status === 'expired',
    booking: booking ? { reference: booking.reference } : null,
  });
}

export function getActiveHoldForEvent(userId, eventId) {
  if (!userId) return null;
  const db = getDb();
  const hold = db
    .prepare("SELECT * FROM holds WHERE user_id = ? AND event_id = ? AND status = 'active' AND expires_at > ?")
    .get(userId, eventId, nowIso());
  if (!hold) return null;
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  const seats = seatsForHold(db, hold.id);
  return serializeHold(hold, event, seats, { holdTtlSeconds: config.holdTtlSeconds });
}

export function getActiveHoldForUser(userId) {
  const db = getDb();
  const hold = db
    .prepare("SELECT * FROM holds WHERE user_id = ? AND status = 'active' AND expires_at > ? ORDER BY created_at DESC LIMIT 1")
    .get(userId, nowIso());
  if (!hold) return null;
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(hold.event_id);
  const seats = seatsForHold(db, hold.id);
  return serializeHold(hold, event, seats, { holdTtlSeconds: config.holdTtlSeconds });
}

export function releaseHoldByToken({ token, userId }) {
  const db = getDb();
  const hold = selectHoldByToken(db, token);
  if (!hold || hold.user_id !== userId) throw notFound('Hold not found.');

  const changes = transaction(() => {
    const fresh = selectHoldByToken(db, token);
    if (fresh.status !== 'active') return [];
    const seats = releaseActiveHoldTx(fresh, 'released');
    return [{ eventId: fresh.event_id, seats }];
  });

  notify(changes);
  return { released: true };
}

export function releaseHoldsForUser(userId) {
  const db = getDb();
  const holds = db
    .prepare("SELECT * FROM holds WHERE user_id = ? AND status = 'active'")
    .all(userId);
  if (holds.length === 0) return 0;

  const changes = transaction(() => {
    const out = [];
    for (const hold of holds) {
      const seats = releaseActiveHoldTx(hold, 'released');
      out.push({ eventId: hold.event_id, seats });
    }
    return out;
  });
  notify(changes);
  return holds.length;
}
