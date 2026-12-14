import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

let server;
let baseUrl;
let db;
let closeDb;
let config;
let tempDir;
let eventId;
let eventSlug = 'test-night';
let organizerId;

function makeClient() {
  let cookie = '';
  async function req(urlPath, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length > 0) {
      cookie = setCookies.map((value) => value.split(';')[0]).join('; ');
    }
    const payload = await response.json().catch(() => null);
    return { status: response.status, data: payload };
  }
  return { req, get cookie() { return cookie; } };
}

async function register(name, email, password = 'Passw0rd!') {
  const client = makeClient();
  const result = await client.req('/auth/register', {
    method: 'POST',
    body: { name, email, password, acceptTerms: true },
  });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return client;
}

async function login(email, password) {
  const client = makeClient();
  const result = await client.req('/auth/login', {
    method: 'POST',
    body: { email, password, remember: true },
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return client;
}

async function seats(client) {
  const result = await client.req(`/events/${eventSlug}/seats?section=Floor`);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data.seats;
}

async function hold(client, label) {
  const all = await seats(client);
  const seat = all.find((item) => item.label === label);
  assert.ok(seat, `seat ${label} exists`);
  return client.req('/holds', { method: 'POST', body: { eventId, seatIds: [seat.id] } });
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seatpulse-test-'));
  process.env.NODE_ENV = 'test';
  process.env.DB_PATH = path.join(tempDir, 'test.db');
  process.env.JWT_SECRET = 'test-only-secret-with-enough-entropy';
  process.env.SEED_ON_START = 'false';
  process.env.BCRYPT_ROUNDS = '4';
  process.env.HOLD_TTL_SECONDS = '300';

  const dbModule = await import('../src/db.js');
  closeDb = dbModule.closeDb;
  db = dbModule.getDb();
  dbModule.migrate();
  config = (await import('../src/config.js')).config;

  const { createApp } = await import('../src/app.js');
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  const now = new Date().toISOString();
  const startsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const hash = await bcrypt.hash('Organizer@12345', 4);
  const organizer = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, avatar_hue, created_at)
       VALUES (?, ?, ?, 'organizer', 280, ?)`,
    )
    .run('Olive Organizer', 'organizer@test.dev', hash, now);
  organizerId = Number(organizer.lastInsertRowid);

  const event = db
    .prepare(
      `INSERT INTO events
        (slug, title, artist, venue, city, category, description, starts_at, doors_at,
         image_url, status, organizer_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
    )
    .run(
      eventSlug,
      'Test Night',
      'The Test Band',
      'Test Arena',
      'Mumbai',
      'Rock',
      'A fixture event for the API test suite.',
      startsAt,
      startsAt,
      '/posters/aurora-nights.svg',
      organizerId,
      now,
      now,
    );
  eventId = Number(event.lastInsertRowid);

  const insertSeat = db.prepare(
    `INSERT INTO seats
      (event_id, section, section_order, row_label, row_index, seat_number, label, category, price_cents, status)
     VALUES (?, 'Floor', 0, ?, ?, ?, ?, 'standard', 100000, 'available')`,
  );
  for (const [rowIndex, rowLabel] of ['A', 'B', 'C'].entries()) {
    for (let number = 1; number <= 3; number += 1) {
      insertSeat.run(eventId, rowLabel, rowIndex, number, `${rowLabel}${number}`);
    }
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb?.();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('health check and public event listings work', async () => {
  const client = makeClient();
  const health = await client.req('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);

  const list = await client.req('/events?sort=soonest');
  assert.equal(list.status, 200);
  assert.equal(list.data.events.length, 1);
  assert.equal(list.data.events[0].slug, eventSlug);

  const detail = await client.req(`/events/${eventSlug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.event.title, 'Test Night');
  assert.equal(detail.data.sections.length, 1);
});

test('registration, session, logout and duplicate email handling', async () => {
  const client = await register('Riya Sharma', 'riya@test.dev');
  const me = await client.req('/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'riya@test.dev');

  const duplicate = await makeClient().req('/auth/register', {
    method: 'POST',
    body: { name: 'Riya Again', email: 'riya@test.dev', password: 'Passw0rd!', acceptTerms: true },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, 'EMAIL_TAKEN');

  const weak = await makeClient().req('/auth/register', {
    method: 'POST',
    body: { name: 'Weak Password', email: 'weak@test.dev', password: 'short', acceptTerms: true },
  });
  assert.equal(weak.status, 400);

  await client.req('/auth/logout', { method: 'POST' });
  const afterLogout = await client.req('/auth/me');
  assert.equal(afterLogout.status, 401);
});

test('unauthenticated users cannot hold or pay', async () => {
  const client = makeClient();
  const all = await seats(client);
  const seat = all.find((item) => item.label === 'A1');
  const result = await client.req('/holds', { method: 'POST', body: { eventId, seatIds: [seat.id] } });
  assert.equal(result.status, 401);
  assert.equal(result.data.error.code, 'AUTH_REQUIRED');
});

test('a seat can only be held once, even under concurrent requests', async () => {
  const [first, second] = await Promise.all([
    register('Concurrent One', 'concurrent1@test.dev'),
    register('Concurrent Two', 'concurrent2@test.dev'),
  ]);
  const all = await seats(first);
  const seat = all.find((item) => item.label === 'A1');

  const results = await Promise.all([
    first.req('/holds', { method: 'POST', body: { eventId, seatIds: [seat.id] } }),
    second.req('/holds', { method: 'POST', body: { eventId, seatIds: [seat.id] } }),
  ]);
  const statuses = results.map((result) => result.status).sort();
  assert.deepEqual(statuses, [201, 409]);

  const winner = results.find((result) => result.status === 201);
  const winnerClient = results[0].status === 201 ? first : second;
  const winnerSeat = winner.data.hold.seats[0];
  assert.equal(winnerSeat.id, seat.id);

  const seatMap = await seats(first);
  assert.equal(seatMap.find((item) => item.id === seat.id).status, 'held');

  const released = await winnerClient.req(`/holds/${winner.data.hold.token}`, { method: 'DELETE' });
  assert.equal(released.status, 200);
  const afterRelease = await seats(first);
  assert.equal(afterRelease.find((item) => item.id === seat.id).status, 'available');
});

test('an expired hold releases its seats when it is next read', async () => {
  const client = await register('Expiry Tester', 'expiry@test.dev');
  const created = await hold(client, 'A2');
  assert.equal(created.status, 201);

  db.prepare('UPDATE holds SET expires_at = ? WHERE token = ?').run(
    new Date(Date.now() - 1000).toISOString(),
    created.data.hold.token,
  );

  const read = await client.req(`/holds/${created.data.hold.token}`);
  assert.equal(read.status, 200);
  assert.equal(read.data.hold.status, 'expired');

  const seatMap = await seats(client);
  const seat = seatMap.find((item) => item.label === 'A2');
  assert.equal(seat.status, 'available');
});

test('declined card returns 402 and keeps the hold active', async () => {
  const client = await register('Card Tester', 'card@test.dev');
  const created = await hold(client, 'A3');
  assert.equal(created.status, 201);

  const declined = await client.req('/bookings', {
    method: 'POST',
    body: {
      holdToken: created.data.hold.token,
      method: 'card',
      card: { number: '4000 0000 0000 0002', name: 'Card Tester', expiry: '12/30', cvc: '123' },
    },
  });
  assert.equal(declined.status, 402);
  assert.equal(declined.data.error.code, 'PAYMENT_DECLINED');

  const read = await client.req(`/holds/${created.data.hold.token}`);
  assert.equal(read.data.hold.status, 'active');

  await client.req(`/holds/${created.data.hold.token}`, { method: 'DELETE' });
});

test('UPI QR payment creates a booking, is idempotent and can be cancelled', async () => {
  const client = await register('UPI Tester', 'upi@test.dev');
  const other = await register('Other User', 'other@test.dev');
  const created = await hold(client, 'B1');
  assert.equal(created.status, 201);
  const token = created.data.hold.token;

  const forbidden = await other.req(`/holds/${token}/upi`);
  assert.equal(forbidden.status, 404);

  const payment = await client.req(`/holds/${token}/upi`);
  assert.equal(payment.status, 200);
  assert.equal(payment.data.payment.upiId, config.upi.id);
  assert.equal(payment.data.payment.amountCents, created.data.hold.pricing.totalCents);
  assert.match(payment.data.payment.qrDataUrl, /^data:image\/png;base64,/);
  assert.match(payment.data.payment.deepLink, /^upi:\/\/pay\?/);
  assert.ok(payment.data.payment.deepLink.includes(encodeURIComponent(config.upi.id)));

  const paid = await client.req('/bookings', { method: 'POST', body: { holdToken: token, method: 'upi' } });
  assert.equal(paid.status, 201);
  assert.equal(paid.data.booking.status, 'confirmed');
  assert.equal(paid.data.booking.paymentBrand, 'upi');
  assert.equal(paid.data.booking.cardLast4, null);

  const repeat = await client.req('/bookings', { method: 'POST', body: { holdToken: token, method: 'upi' } });
  assert.equal(repeat.status, 200);
  assert.equal(repeat.data.alreadyPaid, true);
  assert.equal(repeat.data.booking.reference, paid.data.booking.reference);

  const seatMap = await seats(client);
  assert.equal(seatMap.find((item) => item.label === 'B1').status, 'sold');

  const ticket = await client.req(`/bookings/${paid.data.booking.reference}`);
  assert.equal(ticket.status, 200);
  assert.match(ticket.data.booking.qrDataUrl, /^data:image\/png;base64,/);

  const cancelled = await client.req(`/bookings/${paid.data.booking.reference}/cancel`, { method: 'POST' });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.booking.status, 'cancelled');
  const afterCancel = await seats(client);
  assert.equal(afterCancel.find((item) => item.label === 'B1').status, 'available');
});

test('card payment succeeds and only a masked brand is stored', async () => {
  const client = await register('Visa Tester', 'visa@test.dev');
  const created = await hold(client, 'B2');
  const paid = await client.req('/bookings', {
    method: 'POST',
    body: {
      holdToken: created.data.hold.token,
      method: 'card',
      card: { number: '4242 4242 4242 4242', name: 'Visa Tester', expiry: '12/30', cvc: '123' },
    },
  });
  assert.equal(paid.status, 201);
  assert.equal(paid.data.booking.paymentBrand, 'visa');
  assert.equal(paid.data.booking.cardLast4, '4242');
  assert.equal(paid.data.booking.seatCount, 1);

  const repeat = await client.req('/bookings', {
    method: 'POST',
    body: {
      holdToken: created.data.hold.token,
      method: 'card',
      card: { number: '4242 4242 4242 4242', name: 'Visa Tester', expiry: '12/30', cvc: '123' },
    },
  });
  assert.equal(repeat.status, 200);
  assert.equal(repeat.data.alreadyPaid, true);
});

test('card method requires card details and invalid card numbers are rejected', async () => {
  const client = await register('Validation Tester', 'validation@test.dev');
  const created = await hold(client, 'B3');

  const missing = await client.req('/bookings', {
    method: 'POST',
    body: { holdToken: created.data.hold.token, method: 'card' },
  });
  assert.equal(missing.status, 400);

  const invalid = await client.req('/bookings', {
    method: 'POST',
    body: {
      holdToken: created.data.hold.token,
      method: 'card',
      card: { number: '1234 5678 9012 3456', name: 'Bad Card', expiry: '12/30', cvc: '123' },
    },
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error.code, 'INVALID_CARD');

  await client.req(`/holds/${created.data.hold.token}`, { method: 'DELETE' });
});

test('role-based access separates guests, organizers and admins', async () => {
  const guest = await register('Guest User', 'guest@test.dev');
  const denied = await guest.req('/admin/stats');
  assert.equal(denied.status, 403);

  const organizer = await login('organizer@test.dev', 'Organizer@12345');
  const organizerStats = await organizer.req('/admin/stats');
  assert.equal(organizerStats.status, 200);
  assert.equal(organizerStats.data.scope, 'organizer');

  const organizerUsers = await organizer.req('/admin/users');
  assert.equal(organizerUsers.status, 403);

  const admin = await register('Admin User', 'admin@test.dev');
  db.prepare("UPDATE users SET role = 'admin' WHERE email = 'admin@test.dev'").run();
  const adminLogin = await login('admin@test.dev', 'Passw0rd!');
  const adminStats = await adminLogin.req('/admin/stats');
  assert.equal(adminStats.status, 200);
  assert.equal(adminStats.data.scope, 'admin');
  const users = await adminLogin.req('/admin/users');
  assert.equal(users.status, 200);
  assert.ok(users.data.users.length >= 4);

  const adminId = db.prepare("SELECT id FROM users WHERE email = 'admin@test.dev'").get().id;
  const selfDemote = await adminLogin.req(`/admin/users/${adminId}`, {
    method: 'PATCH',
    body: { role: 'user' },
  });
  assert.equal(selfDemote.status, 409);
  assert.equal(selfDemote.data.error.code, 'SELF_UPDATE');
});

test('admin event creation generates seats and validates the 50,000-seat cap', async () => {
  const admin = await login('admin@test.dev', 'Passw0rd!');
  const payload = {
    title: 'Newly Created Show',
    artist: 'Created Artist',
    venue: 'Created Venue',
    city: 'Pune',
    category: 'Pop',
    description: 'Created by the API test suite.',
    startsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    doorsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    imageUrl: null,
    status: 'published',
    sections: [
      { name: 'Main', category: 'standard', rows: 2, seatsPerRow: 5, priceCents: 150000 },
      { name: 'VIP', category: 'vip', rows: 1, seatsPerRow: 5, priceCents: 500000 },
    ],
  };
  const created = await admin.req('/admin/events', { method: 'POST', body: payload });
  assert.equal(created.status, 201);
  assert.equal(created.data.event.totalSeats, 15);
  assert.equal(created.data.sections.length, 2);

  const tooBig = await admin.req('/admin/events', {
    method: 'POST',
    body: {
      ...payload,
      title: 'Too Big',
      sections: [
        { name: 'Huge 1', category: 'standard', rows: 120, seatsPerRow: 120, priceCents: 150000 },
        { name: 'Huge 2', category: 'standard', rows: 120, seatsPerRow: 120, priceCents: 150000 },
        { name: 'Huge 3', category: 'standard', rows: 120, seatsPerRow: 120, priceCents: 150000 },
        { name: 'Huge 4', category: 'standard', rows: 120, seatsPerRow: 120, priceCents: 150000 },
      ],
    },
  });
  assert.equal(tooBig.status, 400);
  assert.equal(tooBig.data.error.code, 'VALIDATION_ERROR');
});
