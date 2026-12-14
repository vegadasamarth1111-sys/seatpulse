import crypto from 'node:crypto';
import { config } from '../config.js';
import { getDb, transaction } from '../db.js';
import { ApiError, conflict, notFound, nowIso } from '../utils.js';
import { canManageEvent } from '../middleware/auth.js';
import { feeForSubtotal, releaseExpiredHoldsTx, serializeSeats } from './holds.js';
import { publishSeats } from './live.js';

const CARD_BRANDS = [
  { name: 'visa', test: /^4/ },
  { name: 'mastercard', test: /^(5[1-5]|2[2-7])/ },
  { name: 'amex', test: /^3[47]/ },
  { name: 'rupay', test: /^(60|65|81|82)/ },
];

export function detectBrand(number) {
  const digits = String(number).replace(/\D/g, '');
  return CARD_BRANDS.find((brand) => brand.test.test(digits))?.name || 'card';
}

export function luhnValid(number) {
  const digits = String(number).replace(/\D/g, '');
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

export function validateCardDetails(card) {
  const digits = String(card.number || '').replace(/\D/g, '');
  if (!luhnValid(digits)) {
    throw new ApiError(400, 'That card number does not look right. Please check it.', 'INVALID_CARD');
  }
  const brand = detectBrand(digits);
  const cvc = String(card.cvc || '');
  if (!/^\d{3,4}$/.test(cvc) || (brand === 'amex' ? cvc.length !== 4 : cvc.length !== 3)) {
    throw new ApiError(400, brand === 'amex' ? 'Amex cards use a 4-digit CVC.' : 'Enter the 3-digit CVC.', 'INVALID_CVC');
  }
  const match = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(card.expiry || '').trim());
  if (!match) {
    throw new ApiError(400, 'Enter the expiry date as MM/YY.', 'INVALID_EXPIRY');
  }
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) {
    throw new ApiError(400, 'Enter a valid expiry month.', 'INVALID_EXPIRY');
  }
  const endOfMonth = new Date(year, month, 1, 0, 0, 0, 0);
  if (endOfMonth.getTime() <= Date.now()) {
    throw new ApiError(400, 'This card has expired.', 'CARD_EXPIRED');
  }
  if (!card.name || String(card.name).trim().length < 2) {
    throw new ApiError(400, 'Enter the name printed on the card.', 'INVALID_CARD_NAME');
  }
  return { digits, brand, last4: digits.slice(-4), cvc };
}

export function generateReference() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 8; i += 1) suffix += alphabet[crypto.randomInt(alphabet.length)];
  return `SP-${suffix}`;
}

function uniqueReference(db) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const reference = generateReference();
    if (!db.prepare('SELECT 1 FROM bookings WHERE reference = ?').get(reference)) return reference;
  }
  throw new Error('Could not allocate a booking reference.');
}

function bookingSeats(db, bookingId) {
  return db
    .prepare(
      `SELECT id, section, row_label, seat_number, label, category, price_cents, status
       FROM seats WHERE booking_id = ?
       ORDER BY section_order, row_index, seat_number`,
    )
    .all(bookingId);
}

function eventBrief(row) {
  return {
    id: row.event_id,
    slug: row.slug,
    title: row.title,
    artist: row.artist,
    venue: row.venue,
    city: row.city,
    category: row.category,
    startsAt: row.starts_at,
    doorsAt: row.doors_at,
    imageUrl: row.image_url,
    status: row.event_status,
  };
}

export function canCancelBooking(booking, viewer = {}) {
  if (!booking || booking.status !== 'confirmed') return false;
  if (new Date(booking.starts_at).getTime() <= Date.now()) return false;
  if (viewer.role === 'admin') return true;
  if (viewer.role === 'organizer' && Number(booking.organizer_id) === Number(viewer.id)) return true;
  return new Date(booking.starts_at).getTime() - Date.now() > config.cancelWindowHours * 60 * 60 * 1000;
}

export function serializeBooking(row, seats, viewer = {}) {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at,
    subtotalCents: row.subtotal_cents,
    feeCents: row.fee_cents,
    totalCents: row.total_cents,
    currency: 'INR',
    paymentBrand: row.payment_brand,
    cardLast4: row.card_last4,
    seatCount: seats.length,
    seatLabels: seats.map((seat) => seat.label),
    seats: serializeSeats(seats.map((seat) => ({ ...seat }))),
    event: eventBrief(row),
    canCancel: canCancelBooking(row, viewer),
  };
}

const BOOKING_JOIN = `
  SELECT b.*, e.slug, e.title, e.artist, e.venue, e.city, e.category, e.starts_at, e.doors_at,
         e.image_url, e.status AS event_status, e.organizer_id
  FROM bookings b JOIN events e ON e.id = b.event_id
`;

export function listBookingsForUser(userId, { status = '' } = {}) {
  const db = getDb();
  const params = [userId];
  let statusSql = '';
  if (status === 'upcoming' || status === 'past') {
    const comparison = status === 'upcoming' ? '>=' : '<';
    statusSql = ` AND e.starts_at ${comparison} ?`;
    params.push(nowIso());
  } else if (status === 'cancelled') {
    statusSql = " AND b.status IN ('cancelled', 'refunded')";
  } else if (status === 'confirmed') {
    statusSql = " AND b.status = 'confirmed'";
  }

  const rows = db
    .prepare(`${BOOKING_JOIN} WHERE b.user_id = ?${statusSql} ORDER BY e.starts_at ASC, b.created_at DESC`)
    .all(...params);

  return rows.map((row) => serializeBooking(row, bookingSeats(db, row.id), { id: userId, role: 'user' }));
}

export function getBookingForViewer(reference, viewer) {
  const db = getDb();
  const row = db.prepare(`${BOOKING_JOIN} WHERE b.reference = ?`).get(reference);
  if (!row) return null;

  const isOwner = Number(row.user_id) === Number(viewer.id);
  const allowed = isOwner || viewer.role === 'admin' || canManageEvent(viewer, row);
  if (!allowed) return { forbidden: true };

  return { booking: serializeBooking(row, bookingSeats(db, row.id), viewer), row };
}

export function purchaseHold({ userId, holdToken, method = 'card', card }) {
  const db = getDb();
  const paymentMethod = method === 'upi' ? 'upi' : 'card';
  const normalized =
    paymentMethod === 'card' ? validateCardDetails(card) : { brand: 'upi', last4: null };

  if (paymentMethod === 'card' && normalized.digits.endsWith('0002')) {
    throw new ApiError(402, 'Your card was declined by the issuer. Try a different card.', 'PAYMENT_DECLINED');
  }

  const initial = db.prepare('SELECT * FROM holds WHERE token = ?').get(holdToken);
  if (!initial || initial.user_id !== userId) throw notFound('Hold not found.');

  if (initial.status === 'completed') {
    const existing = db.prepare(`${BOOKING_JOIN} WHERE b.hold_id = ?`).get(initial.id);
    if (existing) {
      return {
        alreadyPaid: true,
        booking: serializeBooking(existing, bookingSeats(db, existing.id), { id: userId, role: 'user' }),
      };
    }
  }

  if (initial.status !== 'active') {
    throw new ApiError(410, 'This hold is no longer active. Please pick your seats again.', 'HOLD_EXPIRED');
  }

  if (initial.expires_at <= nowIso()) {
    const changes = transaction(() => {
      const hold = db.prepare('SELECT * FROM holds WHERE id = ?').get(initial.id);
      const seats = db
        .prepare("SELECT id FROM seats WHERE hold_id = ? AND status = 'held'")
        .all(hold.id);
      db.prepare("UPDATE seats SET status = 'available', hold_id = NULL WHERE hold_id = ? AND status = 'held'").run(
        hold.id,
      );
      db.prepare("UPDATE holds SET status = 'expired' WHERE id = ?").run(hold.id);
      return [{ eventId: hold.event_id, seats: seats.map((seat) => ({ ...seat, status: 'available' })) }];
    });
    for (const change of changes) publishSeats(change.eventId, change.seats);
    throw new ApiError(410, 'Your hold expired before payment. Please pick your seats again.', 'HOLD_EXPIRED');
  }

  const result = transaction(() => {
    const hold = db.prepare('SELECT * FROM holds WHERE token = ?').get(holdToken);
    if (!hold || hold.user_id !== userId) throw notFound('Hold not found.');
    if (hold.status !== 'active' || hold.expires_at <= nowIso()) {
      throw new ApiError(410, 'This hold expired. Please pick your seats again.', 'HOLD_EXPIRED');
    }

    const heldSeats = db
      .prepare(
        `SELECT id, label, price_cents FROM seats
         WHERE hold_id = ? AND status = 'held'
         ORDER BY section_order, row_index, seat_number`,
      )
      .all(hold.id);

    if (heldSeats.length === 0) {
      throw conflict('There are no seats attached to this hold.', 'HOLD_EMPTY');
    }

    const subtotal = heldSeats.reduce((sum, seat) => sum + seat.price_cents, 0);
    const fee = feeForSubtotal(subtotal);
    const total = subtotal + fee;
    const reference = uniqueReference(db);
    const now = nowIso();

    const bookingResult = db
      .prepare(
        `INSERT INTO bookings
          (reference, user_id, event_id, hold_id, subtotal_cents, fee_cents, total_cents,
           status, payment_brand, card_last4, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`,
      )
      .run(reference, userId, hold.event_id, hold.id, subtotal, fee, total, normalized.brand, normalized.last4, now);

    const bookingId = Number(bookingResult.lastInsertRowid);
    const updated = db
      .prepare(
        `UPDATE seats SET status = 'sold', hold_id = NULL, booking_id = ?
         WHERE hold_id = ? AND status = 'held'`,
      )
      .run(bookingId, hold.id);

    if (Number(updated.changes) !== heldSeats.length) {
      throw conflict('One of your seats was released before payment. No charge was made.', 'SEAT_CONFLICT');
    }

    db.prepare("UPDATE holds SET status = 'completed', completed_at = ? WHERE id = ?").run(now, hold.id);
    db.prepare(
      `INSERT INTO payments
        (booking_id, amount_cents, status, provider, provider_ref, card_brand, card_last4, created_at)
       VALUES (?, ?, 'paid', ?, ?, ?, ?, ?)`,
    ).run(
      bookingId,
      total,
      paymentMethod === 'upi' ? 'sandbox_upi' : 'sandbox',
      `${paymentMethod === 'upi' ? 'upi' : 'sandbox'}_${crypto.randomUUID()}`,
      normalized.brand,
      normalized.last4,
      now,
    );

    const row = db.prepare(`${BOOKING_JOIN} WHERE b.id = ?`).get(bookingId);
    return {
      booking: serializeBooking(row, bookingSeats(db, bookingId), { id: userId, role: 'user' }),
      seats: heldSeats.map((seat) => ({ ...seat, status: 'sold' })),
      eventId: hold.event_id,
    };
  });

  publishSeats(result.eventId, result.seats);
  return { alreadyPaid: false, booking: result.booking };
}

export function cancelBooking({ reference, viewer }) {
  const db = getDb();
  const row = db.prepare(`${BOOKING_JOIN} WHERE b.reference = ?`).get(reference);
  if (!row) throw notFound('Booking not found.');

  const isOwner = Number(row.user_id) === Number(viewer.id);
  const manager = viewer.role === 'admin' || canManageEvent(viewer, row);
  if (!isOwner && !manager) throw notFound('Booking not found.');
  if (row.status !== 'confirmed') {
    throw conflict('This booking is not active.', 'BOOKING_NOT_ACTIVE');
  }
  if (new Date(row.starts_at).getTime() <= Date.now()) {
    throw conflict('This event has already started, so it can no longer be cancelled.', 'EVENT_STARTED');
  }
  if (isOwner && !manager) {
    const hours = (new Date(row.starts_at).getTime() - Date.now()) / 3_600_000;
    if (hours < config.cancelWindowHours) {
      throw conflict(
        `Tickets can be cancelled up to ${config.cancelWindowHours} hours before the show.`,
        'CANCEL_WINDOW_CLOSED',
      );
    }
  }

  const changes = transaction(() => {
    const fresh = db.prepare('SELECT * FROM bookings WHERE id = ?').get(row.id);
    if (fresh.status !== 'confirmed') throw conflict('This booking is not active.', 'BOOKING_NOT_ACTIVE');

    const seats = db
      .prepare("SELECT id, label FROM seats WHERE booking_id = ? AND status = 'sold'")
      .all(fresh.id);
    db.prepare("UPDATE seats SET status = 'available', booking_id = NULL WHERE booking_id = ? AND status = 'sold'").run(
      fresh.id,
    );
    db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE id = ?").run(nowIso(), fresh.id);
    db.prepare(
      `INSERT INTO payments
        (booking_id, amount_cents, status, provider, provider_ref, card_brand, card_last4, created_at)
       VALUES (?, ?, 'refunded', 'sandbox', ?, ?, ?, ?)`,
    ).run(
      fresh.id,
      fresh.total_cents,
      `refund_${crypto.randomUUID()}`,
      fresh.payment_brand,
      fresh.card_last4,
      nowIso(),
    );

    return [{ eventId: fresh.event_id, seats: seats.map((seat) => ({ ...seat, status: 'available' })) }];
  });

  for (const change of changes) publishSeats(change.eventId, change.seats);

  const freshRow = db.prepare(`${BOOKING_JOIN} WHERE b.id = ?`).get(row.id);
  return serializeBooking(freshRow, bookingSeats(db, row.id), viewer);
}

/** Admin/organizer booking browser. */
export function listAllBookings({ q = '', status = '', eventId = '', organizerId = null, page = 1, limit = 20 }) {
  const db = getDb();
  const where = [];
  const params = [];

  if (organizerId) {
    where.push('e.organizer_id = ?');
    params.push(organizerId);
  }
  if (status) {
    where.push('b.status = ?');
    params.push(status);
  }
  if (eventId) {
    where.push('b.event_id = ?');
    params.push(Number(eventId));
  }
  if (q) {
    where.push('(b.reference LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR e.title LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const base = `FROM bookings b JOIN events e ON e.id = b.event_id JOIN users u ON u.id = b.user_id${whereSql}`;
  const total = db.prepare(`SELECT COUNT(*) AS total ${base}`).get(...params).total;
  const offset = (page - 1) * limit;
  const rows = db
    .prepare(
      `SELECT b.*, e.slug, e.title, e.artist, e.venue, e.city, e.category, e.starts_at, e.doors_at,
              e.image_url, e.status AS event_status, e.organizer_id, u.name AS user_name, u.email AS user_email
       ${base}
       ORDER BY b.created_at DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  return {
    bookings: rows.map((row) => {
      const booking = serializeBooking(row, bookingSeats(db, row.id), { id: row.user_id, role: 'user' });
      return { ...booking, user: { id: row.user_id, name: row.user_name, email: row.user_email } };
    }),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

/** Release holds that expired while the server was down. */
export function expireStaleHolds() {
  return transaction(() => releaseExpiredHoldsTx(nowIso()));
}
