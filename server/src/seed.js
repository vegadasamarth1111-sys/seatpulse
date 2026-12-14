import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config, DEMO_ACCOUNTS } from './config.js';
import { getDb, migrate, transaction, closeDb } from './db.js';
import { addSecondsIso, nowIso, randomToken, slugify } from './utils.js';

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20260214);
const pick = (items) => items[Math.floor(rand() * items.length)];
const randomInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

function shuffle(items, rng = rand) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function showTime(daysFromNow, hour = 19, minute = 30) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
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

function insertEvent(db, organizerId, data) {
  const now = nowIso();
  let slug = slugify(data.title) || `show-${randomToken(3)}`;
  let suffix = 0;
  while (db.prepare('SELECT 1 FROM events WHERE slug = ?').get(slug)) {
    suffix += 1;
    slug = `${slugify(data.title)}-${suffix}`;
  }

  const result = db
    .prepare(
      `INSERT INTO events
        (slug, title, artist, venue, city, category, description, starts_at, doors_at,
         image_url, status, organizer_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      slug,
      data.title,
      data.artist,
      data.venue,
      data.city,
      data.category,
      data.description,
      data.startsAt,
      data.doorsAt,
      data.imageUrl,
      data.status || 'published',
      organizerId,
      now,
      now,
    );

  const eventId = Number(result.lastInsertRowid);
  const insertSeat = db.prepare(
    `INSERT INTO seats
      (event_id, section, section_order, row_label, row_index, seat_number, label, category, price_cents, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
  );

  data.sections.forEach((section, sectionIndex) => {
    for (let rowIndex = 0; rowIndex < section.rows; rowIndex += 1) {
      const prefix = rowLabel(rowIndex);
      for (let seatNumber = 1; seatNumber <= section.seatsPerRow; seatNumber += 1) {
        insertSeat.run(
          eventId,
          section.name,
          sectionIndex,
          prefix,
          rowIndex,
          seatNumber,
          `${prefix}${seatNumber}`,
          section.category,
          section.priceCents,
        );
      }
    }
  });

  return eventId;
}

function referenceFor(index) {
  return `SP-SEED${String(index).padStart(4, '0')}`;
}

function seedDatabaseData({ reset = false } = {}) {
  const db = getDb();

  if (reset) {
    db.exec(`
      DELETE FROM seats;
      DELETE FROM payments;
      DELETE FROM bookings;
      DELETE FROM holds;
      DELETE FROM password_resets;
      DELETE FROM events;
      DELETE FROM users;
      DELETE FROM sqlite_sequence WHERE name IN
        ('users','events','holds','bookings','seats','payments','password_resets');
    `);
  }

  if (db.prepare('SELECT COUNT(*) AS total FROM users').get().total > 0) {
    return { skipped: true };
  }

  const demoHash = bcrypt.hashSync(DEMO_ACCOUNTS[2].password, config.bcryptRounds);
  const adminHash = bcrypt.hashSync(DEMO_ACCOUNTS[0].password, config.bcryptRounds);
  const organizerHash = bcrypt.hashSync(DEMO_ACCOUNTS[1].password, config.bcryptRounds);

  const attendees = [
    { name: 'Priya Nair', email: 'priya@seatpulse.dev', hue: 330 },
    { name: 'Rohan Das', email: 'rohan@seatpulse.dev', hue: 200 },
    { name: 'Meera Iyer', email: 'meera@seatpulse.dev', hue: 145 },
    { name: 'Kabir Shah', email: 'kabir@seatpulse.dev', hue: 35 },
    { name: 'Ananya Bose', email: 'ananya@seatpulse.dev', hue: 280 },
    { name: 'Dev Patel', email: 'dev@seatpulse.dev', hue: 15 },
    { name: 'Tara Menon', email: 'tara@seatpulse.dev', hue: 185 },
  ];

  const summary = transaction(() => {
    const insertUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, role, avatar_hue, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const created = new Date();
    const earlier = (days) => new Date(created.getTime() - days * 86400000).toISOString();

    const admin = Number(
      insertUser.run('Aarav Mehta', DEMO_ACCOUNTS[0].email, adminHash, 'admin', 265, earlier(90), earlier(1))
        .lastInsertRowid,
    );
    const organizerId = Number(
      insertUser.run(
        'Nisha Rao',
        DEMO_ACCOUNTS[1].email,
        organizerHash,
        'organizer',
        20,
        earlier(75),
        earlier(1),
      ).lastInsertRowid,
    );
    const sam = Number(
      insertUser.run('Sam Kapoor', DEMO_ACCOUNTS[2].email, demoHash, 'user', 190, earlier(60), earlier(1))
        .lastInsertRowid,
    );

    const attendeeIds = attendees.map((attendee, index) =>
      Number(
        insertUser.run(
          attendee.name,
          attendee.email,
          demoHash,
          'user',
          attendee.hue,
          earlier(50 - index * 3),
          earlier(randomInt(1, 12)),
        ).lastInsertRowid,
      ),
    );

    const sections = {
      aurora: [
        { name: 'Floor', category: 'premium', rows: 10, seatsPerRow: 14, priceCents: 450000 },
        { name: 'Lower Bowl', category: 'standard', rows: 12, seatsPerRow: 18, priceCents: 280000 },
        { name: 'Balcony', category: 'balcony', rows: 8, seatsPerRow: 20, priceCents: 150000 },
      ],
      midnight: [
        { name: 'Floor', category: 'vip', rows: 8, seatsPerRow: 12, priceCents: 550000 },
        { name: 'Standing', category: 'premium', rows: 10, seatsPerRow: 16, priceCents: 320000 },
        { name: 'Balcony', category: 'standard', rows: 6, seatsPerRow: 18, priceCents: 190000 },
      ],
      echoes: [
        { name: 'Front Row', category: 'premium', rows: 8, seatsPerRow: 12, priceCents: 350000 },
        { name: 'Lawn', category: 'standard', rows: 10, seatsPerRow: 20, priceCents: 180000 },
      ],
      skyline: [
        { name: 'VIP Pit', category: 'vip', rows: 6, seatsPerRow: 10, priceCents: 750000 },
        { name: 'Floor', category: 'premium', rows: 10, seatsPerRow: 16, priceCents: 400000 },
        { name: 'General', category: 'standard', rows: 12, seatsPerRow: 24, priceCents: 220000 },
      ],
      crimson: [
        { name: 'Floor', category: 'premium', rows: 9, seatsPerRow: 16, priceCents: 380000 },
        { name: 'Balcony', category: 'standard', rows: 7, seatsPerRow: 18, priceCents: 200000 },
      ],
      monolith: [
        ...['A', 'B', 'C', 'D'].map((suffix) => ({
          name: `Floor ${suffix}`,
          category: 'vip',
          rows: 50,
          seatsPerRow: 50,
          priceCents: 1250000,
        })),
        ...Array.from({ length: 8 }, (_, index) => ({
          name: `Lower ${index + 1}`,
          category: 'premium',
          rows: 50,
          seatsPerRow: 50,
          priceCents: 650000,
        })),
        ...Array.from({ length: 8 }, (_, index) => ({
          name: `Upper ${index + 1}`,
          category: 'standard',
          rows: 50,
          seatsPerRow: 50,
          priceCents: 300000,
        })),
      ],
      harbor: [
        { name: 'Floor', category: 'premium', rows: 8, seatsPerRow: 14, priceCents: 320000 },
        { name: 'Balcony', category: 'standard', rows: 6, seatsPerRow: 18, priceCents: 180000 },
      ],
      afterhours: [{ name: 'Rooftop', category: 'premium', rows: 5, seatsPerRow: 10, priceCents: 250000 }],
    };

    const eventSpecs = [
      {
        key: 'aurora',
        title: 'Aurora Nights',
        artist: 'Aurora Vale',
        venue: 'Jio World Garden',
        city: 'Mumbai',
        category: 'Pop',
        description:
          'Aurora Vale brings her shimmering synth-pop spectacle to Mumbai for one night only. Expect the full visual production, a string quartet on the title track, and a closing confetti storm.',
        startsAt: showTime(18),
        doorsAt: showTime(18, 18, 0),
        imageUrl: '/posters/aurora-nights.svg',
        sections: sections.aurora,
        soldRatio: 0.19,
      },
      {
        key: 'midnight',
        title: 'Midnight Circuit',
        artist: 'Neon Pulse',
        venue: 'Phoenix Marketcity Arena',
        city: 'Bengaluru',
        category: 'Electronic',
        description:
          'Neon Pulse bring their pulsating live-electronic set to Bengaluru. Two hours of bass, lasers and unreleased material from the upcoming record.',
        startsAt: showTime(32),
        doorsAt: showTime(32, 18, 30),
        imageUrl: '/posters/midnight-circuit.svg',
        sections: sections.midnight,
        soldRatio: 0.24,
      },
      {
        key: 'echoes',
        title: 'Echoes Unplugged',
        artist: 'Aria Sen',
        venue: 'Siri Fort Amphitheatre',
        city: 'New Delhi',
        category: 'Acoustic',
        description:
          'An intimate acoustic evening with Aria Sen under the open sky. Stripped-back arrangements, stories behind the songs, and a guest appearance from her first band.',
        startsAt: showTime(47),
        doorsAt: showTime(47, 18, 30),
        imageUrl: '/posters/echoes-unplugged.svg',
        sections: sections.echoes,
        soldRatio: 0.32,
      },
      {
        key: 'skyline',
        title: 'Skyline Fest 2026',
        artist: 'Various Artists',
        venue: 'Mahalaxmi Lawns',
        city: 'Pune',
        category: 'Festival',
        description:
          'One stage, eight acts, twelve hours. Skyline Fest returns with a genre-spanning line-up, a food village, and an after-dark headline set you will talk about for months.',
        startsAt: showTime(63, 16, 0),
        doorsAt: showTime(63, 14, 0),
        imageUrl: '/posters/skyline-fest.svg',
        sections: sections.skyline,
        soldRatio: 0.21,
      },
      {
        key: 'crimson',
        title: 'Crimson Reverie',
        artist: 'The Velvet Hours',
        venue: 'Gachibowli Indoor Stadium',
        city: 'Hyderabad',
        category: 'Rock',
        description:
          'The Velvet Hours bring their towering, cinematic rock show to Hyderabad. Loud, theatrical, and built for a room full of people singing every word.',
        startsAt: showTime(76),
        doorsAt: showTime(76, 18, 0),
        imageUrl: '/posters/crimson-reverie.svg',
        sections: sections.crimson,
        soldRatio: 0.18,
      },
      {
        key: 'monolith',
        title: 'Monolith: World Tour',
        artist: 'KAIJU',
        venue: 'Narendra Modi Stadium',
        city: 'Ahmedabad',
        category: 'Arena',
        description:
          'The biggest production of the year lands in Ahmedabad. 50,000 seats, a 360-degree stage, and a sound system built to be felt as much as heard.',
        startsAt: showTime(95, 19, 0),
        doorsAt: showTime(95, 16, 0),
        imageUrl: '/posters/monolith.svg',
        sections: sections.monolith,
        soldRatio: 0.012,
      },
      {
        key: 'harbor',
        title: 'Neon Harbor Live',
        artist: 'Harbor Lights',
        venue: 'The Bay Arena',
        city: 'Mumbai',
        category: 'Electronic',
        description: 'A sold-out night by the water with Harbor Lights, captured here in your ticket history.',
        startsAt: showTime(-30),
        doorsAt: showTime(-30, 18, 0),
        imageUrl: '/posters/neon-harbor.svg',
        sections: sections.harbor,
        soldRatio: 0.35,
        isPast: true,
      },
      {
        key: 'afterhours',
        title: 'Afterhours: Rooftop Sessions',
        artist: 'Mira & Friends',
        venue: 'The Terrace, Colaba',
        city: 'Mumbai',
        category: 'Acoustic',
        description: 'A secret rooftop show for 50 people. Currently in production — details coming soon.',
        startsAt: showTime(54, 20, 0),
        doorsAt: showTime(54, 19, 30),
        imageUrl: '/posters/afterhours.svg',
        sections: sections.afterhours,
        soldRatio: 0,
        status: 'draft',
      },
    ];

    const events = {};
    for (const spec of eventSpecs) {
      const id = insertEvent(db, organizerId, {
        title: spec.title,
        artist: spec.artist,
        venue: spec.venue,
        city: spec.city,
        category: spec.category,
        description: spec.description,
        startsAt: spec.startsAt,
        doorsAt: spec.doorsAt,
        imageUrl: spec.imageUrl,
        status: spec.status || 'published',
        sections: spec.sections,
      });
      events[spec.key] = { id, spec };
    }

    const seatRowsByEvent = new Map();
    const seatsFor = (eventId) => {
      if (!seatRowsByEvent.has(eventId)) {
        const rows = db
          .prepare(
            `SELECT id, section, row_label, row_index, seat_number, label, price_cents, status
             FROM seats WHERE event_id = ? ORDER BY section_order, row_index, seat_number`,
          )
          .all(eventId);
        const byLabel = new Map(rows.map((seat) => [`${seat.section}|${seat.label}`, seat]));
        seatRowsByEvent.set(eventId, { rows, byLabel });
      }
      return seatRowsByEvent.get(eventId);
    };

    let referenceCounter = 0;
    const insertBooking = db.prepare(
      `INSERT INTO bookings
        (reference, user_id, event_id, hold_id, subtotal_cents, fee_cents, total_cents,
         status, payment_brand, card_last4, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, 'confirmed', ?, ?, ?)`,
    );
    const markSold = db.prepare("UPDATE seats SET status = 'sold', booking_id = ? WHERE id = ?");
    const insertPayment = db.prepare(
      `INSERT INTO payments
        (booking_id, amount_cents, status, provider, provider_ref, card_brand, card_last4, created_at)
       VALUES (?, ?, 'paid', 'sandbox', ?, ?, ?, ?)`,
    );

    function createBooking(userId, eventId, seats, createdAt) {
      const subtotal = seats.reduce((sum, seat) => sum + seat.price_cents, 0);
      const fee = Math.round(subtotal * config.feeRate);
      const total = subtotal + fee;
      const brand = pick(['visa', 'mastercard', 'rupay']);
      const last4 = String(randomInt(1000, 9999));
      referenceCounter += 1;
      const reference = referenceFor(referenceCounter);
      const result = insertBooking.run(
        reference,
        userId,
        eventId,
        subtotal,
        fee,
        total,
        brand,
        last4,
        createdAt,
      );
      const bookingId = Number(result.lastInsertRowid);
      for (const seat of seats) markSold.run(bookingId, seat.id);
      insertPayment.run(
        bookingId,
        total,
        `seed_${crypto.randomUUID()}`,
        brand,
        last4,
        createdAt,
      );
      return { id: bookingId, reference };
    }

    function sellSeats(eventKey, count, { attendeePool = attendeeIds, sample = false, daysAgo = null } = {}) {
      const { id: eventId } = events[eventKey];
      const { rows } = seatsFor(eventId);
      const available = rows.filter((seat) => seat.status === 'available');
      if (available.length === 0) return [];
      const chosen = shuffle(available).slice(0, Math.min(count, available.length));
      const created = [];
      let cursor = 0;
      while (cursor < chosen.length) {
        const size = Math.min(randomInt(1, 4), chosen.length - cursor);
        const group = chosen.slice(cursor, cursor + size);
        cursor += size;
        const userId = sample ? attendeePool[created.length % attendeePool.length] : pick(attendeePool);
        const createdAt = daysAgo !== null
          ? new Date(Date.now() - daysAgo * 86400000 + randomInt(0, 6) * 3600000).toISOString()
          : new Date(Date.now() - rand() * 6 * 86400000).toISOString();
        const booking = createBooking(userId, eventId, group, createdAt);
        for (const seat of group) seat.status = 'sold';
        created.push(booking);
      }
      return created;
    }

    function reserveSeats(eventKey, section, label, userId, daysAgo = null) {
      const { id: eventId } = events[eventKey];
      const { byLabel } = seatsFor(eventId);
      const seat = byLabel.get(`${section}|${label}`);
      if (!seat || seat.status !== 'available') return null;
      const createdAt = daysAgo !== null
        ? new Date(Date.now() - daysAgo * 86400000).toISOString()
        : new Date(Date.now() - 2 * 86400000).toISOString();
      const booking = createBooking(userId, eventId, [seat], createdAt);
      seat.status = 'sold';
      return booking;
    }

    // Give the demo attendee real ticket history to explore.
    reserveSeats('aurora', 'Floor', 'B7', sam);
    reserveSeats('aurora', 'Floor', 'B8', sam);
    reserveSeats('skyline', 'VIP Pit', 'C5', sam);
    reserveSeats('skyline', 'VIP Pit', 'C6', sam);
    reserveSeats('harbor', 'Floor', 'A9', sam, 31);
    reserveSeats('harbor', 'Floor', 'A10', sam, 31);

    const newBookingsPerEvent = {};
    for (const spec of eventSpecs.filter((entry) => entry.status !== 'draft')) {
      const { id: eventId, spec: eventSpec } = events[spec.key];
      const { rows } = seatsFor(eventId);
      const target = Math.max(4, Math.round(rows.length * eventSpec.soldRatio));
      const before = rows.filter((seat) => seat.status === 'sold').length;
      newBookingsPerEvent[spec.key] = sellSeats(spec.key, target - before, {
        daysAgo: eventSpec.isPast ? 31 : null,
      }).length;
    }

    // Some seats are blocked by production, independent of sales.
    for (const key of ['aurora', 'skyline', 'monolith']) {
      const { id: eventId } = events[key];
      const { rows } = seatsFor(eventId);
      const pool = shuffle(rows.filter((seat) => seat.status === 'available')).slice(0, key === 'monolith' ? 24 : 3);
      for (const seat of pool) {
        db.prepare("UPDATE seats SET status = 'blocked' WHERE id = ?").run(seat.id);
        seat.status = 'blocked';
      }
    }

    // Live holds, so the seat map shows "held" seats immediately.
    const insertHold = db.prepare(
      `INSERT INTO holds (token, user_id, event_id, status, expires_at, created_at)
       VALUES (?, ?, ?, 'active', ?, ?)`,
    );
    const holdPlan = [
      { eventKey: 'aurora', userId: attendeeIds[0], seats: 2 },
      { eventKey: 'midnight', userId: attendeeIds[1], seats: 3 },
      { eventKey: 'monolith', userId: attendeeIds[2], seats: 2 },
      { eventKey: 'monolith', userId: attendeeIds[3], seats: 4 },
    ];
    let holdsCreated = 0;
    for (const plan of holdPlan) {
      const { id: eventId } = events[plan.eventKey];
      const { rows } = seatsFor(eventId);
      const available = rows.filter((seat) => seat.status === 'available');
      if (available.length < plan.seats) continue;
      const chosen = shuffle(available).slice(0, plan.seats);
      const now = new Date();
      const token = randomToken(24);
      const holdId = Number(
        insertHold.run(token, plan.userId, eventId, addSecondsIso(420 + randomInt(0, 240), now.getTime()), now.toISOString())
          .lastInsertRowid,
      );
      for (const seat of chosen) {
        db.prepare("UPDATE seats SET status = 'held', hold_id = ? WHERE id = ? AND status = 'available'").run(
          holdId,
          seat.id,
        );
        seat.status = 'held';
      }
      holdsCreated += 1;
    }

    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM users) AS users,
          (SELECT COUNT(*) FROM events) AS events,
          (SELECT COUNT(*) FROM seats) AS seats,
          (SELECT COUNT(*) FROM bookings) AS bookings,
          (SELECT COUNT(*) FROM holds) AS holds`,
      )
      .get();

    return {
      skipped: false,
      counts,
      adminId: admin,
      organizerId,
      demoUserId: sam,
      bookingsByEvent: newBookingsPerEvent,
      holdsCreated,
    };
  });

  return summary;
}

export function seedDatabase(options = {}) {
  migrate();
  return seedDatabaseData(options);
}

export function resetDatabase() {
  return seedDatabase({ reset: true });
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isDirectRun) {
  const reset = process.argv.includes('--reset');
  const result = seedDatabase({ reset });
  if (result.skipped) {
    console.log('Database already contains data. Run "npm run seed:reset" to wipe and reseed.');
  } else {
    const { counts } = result;
    console.log('');
    console.log('  SeatPulse demo data seeded');
    console.log(`  ${counts.users} users · ${counts.events} events · ${counts.seats.toLocaleString('en-IN')} seats`);
    console.log(`  ${counts.bookings} bookings · ${counts.holds} holds`);
    console.log('');
    console.log('  admin@seatpulse.dev / Admin@12345');
    console.log('  organizer@seatpulse.dev / Organizer@12345');
    console.log('  sam@seatpulse.dev / Demo@12345');
    console.log('');
  }
  closeDb();
}
