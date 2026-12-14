import { getDb } from '../db.js';
import { getActiveHoldForEvent } from './holds.js';

export function mapEventSummary(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    artist: row.artist,
    venue: row.venue,
    city: row.city,
    category: row.category,
    description: row.description,
    startsAt: row.starts_at,
    doorsAt: row.doors_at,
    imageUrl: row.image_url,
    status: row.status,
    priceFromCents: row.price_from_cents ?? 0,
    totalSeats: Number(row.total_seats ?? 0),
    availableSeats: Number(row.available_seats ?? 0),
    heldSeats: Number(row.held_seats ?? 0),
    soldSeats: Number(row.sold_seats ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SUMMARY_COLUMNS = `
  e.*,
  (SELECT MIN(price_cents) FROM seats s WHERE s.event_id = e.id) AS price_from_cents,
  (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id) AS total_seats,
  (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'available') AS available_seats,
  (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'held') AS held_seats,
  (SELECT COUNT(*) FROM seats s WHERE s.event_id = e.id AND s.status = 'sold') AS sold_seats
`;

export function listPublicEvents({ q = '', city = '', category = '', sort = 'soonest', page = 1, limit = 12 }) {
  const db = getDb();
  const now = new Date().toISOString();
  const where = ["e.status = 'published'", 'e.starts_at > ?'];
  const params = [now];

  if (q) {
    where.push('(e.title LIKE ? OR e.artist LIKE ? OR e.venue LIKE ? OR e.city LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (city) {
    where.push('e.city = ?');
    params.push(city);
  }
  if (category) {
    where.push('e.category = ?');
    params.push(category);
  }

  const whereSql = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS total FROM events e WHERE ${whereSql}`).get(...params).total;
  const orderSql =
    sort === 'price'
      ? 'price_from_cents ASC, e.starts_at ASC'
      : sort === 'newest'
        ? 'e.created_at DESC'
        : 'e.starts_at ASC';
  const offset = (page - 1) * limit;

  const rows = db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM events e
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  const meta = db
    .prepare("SELECT DISTINCT city FROM events e WHERE e.status = 'published' AND e.starts_at > ? ORDER BY city")
    .all(now)
    .map((row) => row.city);
  const categories = db
    .prepare("SELECT DISTINCT category FROM events e WHERE e.status = 'published' AND e.starts_at > ? ORDER BY category")
    .all(now)
    .map((row) => row.category);

  return {
    events: rows.map(mapEventSummary),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
    filters: { cities: meta, categories },
  };
}

export function sectionsForEvent(eventId) {
  const db = getDb();
  return db
    .prepare(
      `SELECT
         section,
         MIN(section_order) AS section_order,
         category,
         MIN(price_cents) AS price_cents,
         COUNT(*) AS total_seats,
         COUNT(DISTINCT row_label) AS row_count,
         MAX(seat_number) AS seats_per_row,
         SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available_seats,
         SUM(CASE WHEN status = 'held' THEN 1 ELSE 0 END) AS held_seats,
         SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS sold_seats
       FROM seats WHERE event_id = ?
       GROUP BY section, category
       ORDER BY section_order ASC`,
    )
    .all(eventId)
    .map((row) => ({
      name: row.section,
      category: row.category,
      priceCents: row.price_cents,
      rows: row.row_count,
      seatsPerRow: row.seats_per_row,
      totalSeats: row.total_seats,
      availableSeats: row.available_seats,
      heldSeats: row.held_seats,
      soldSeats: row.sold_seats,
      order: row.section_order,
    }));
}

export function getEventBySlug(slug, viewerId = null) {
  const db = getDb();
  const row = db
    .prepare(`SELECT ${SUMMARY_COLUMNS} FROM events e WHERE e.slug = ?`)
    .get(slug);

  if (!row || row.status !== 'published') return null;

  const organizer = db.prepare('SELECT id, name FROM users WHERE id = ?').get(row.organizer_id);
  const sections = sectionsForEvent(row.id);
  const viewerHold = viewerId ? getActiveHoldForEvent(viewerId, row.id) : null;

  return {
    event: {
      ...mapEventSummary(row),
      organizer: organizer ? { id: organizer.id, name: organizer.name } : null,
    },
    sections,
    viewerHold,
  };
}

export function getSeatsForSection(eventId, sectionName) {
  const db = getDb();
  const section = db
    .prepare(
      `SELECT section FROM seats WHERE event_id = ? AND section = ?
       GROUP BY section LIMIT 1`,
    )
    .get(eventId, sectionName);
  if (!section) return null;

  const rows = db
    .prepare(
      `SELECT id, section, row_label, row_index, seat_number, label, category, price_cents, status
       FROM seats WHERE event_id = ? AND section = ?
       ORDER BY row_index ASC, seat_number ASC`,
    )
    .all(eventId, sectionName);

  return {
    section: sectionName,
    seats: rows.map((seat) => ({
      id: seat.id,
      section: seat.section,
      row: seat.row_label,
      rowIndex: seat.row_index,
      number: seat.seat_number,
      label: seat.label,
      category: seat.category,
      priceCents: seat.price_cents,
      status: seat.status,
    })),
  };
}

/** Used by the admin/organizer surface. */
export function getEventForAdmin(eventId) {
  const db = getDb();
  return db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) || null;
}

export function categoryBadge(category) {
  return category;
}
