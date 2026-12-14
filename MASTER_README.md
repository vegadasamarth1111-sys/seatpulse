# SeatPulse — The Master Guide

> One file that explains **what this app is**, **what it is built with**, **how the pieces fit together**, and **the core engineering fundamentals behind it**.
>
> Read this top to bottom once. After that, use it as a map when you open the code.
>
> - Plain-English walkthrough first.
> - Code and diagrams second.
> - "How to rebuild it from zero" at the end.

---

## Table of contents

1. [What this app is](#1-what-this-app-is)
2. [The mental model (cinema ticket counter)](#2-the-mental-model-cinema-ticket-counter)
3. [What is used, and why](#3-what-is-used-and-why)
4. [Run it in 5 minutes](#4-run-it-in-5-minutes)
5. [Project map](#5-project-map)
6. [How one request travels](#6-how-one-request-travels)
7. [The 10 fundamentals (the real learning)](#7-the-10-fundamentals-the-real-learning)
8. [Database design](#8-database-design)
9. [The booking journey, end to end](#9-the-booking-journey-end-to-end)
10. [Payments: card and UPI QR](#10-payments-card-and-upi-qr)
11. [Security model](#11-security-model)
12. [Testing](#12-testing)
13. [Build it from zero — 12 steps](#13-build-it-from-zero--12-steps)
14. [Reading order for the code](#14-reading-order-for-the-code)
15. [What to say in an interview](#15-what-to-say-in-an-interview)
16. [Troubleshooting](#16-troubleshooting)
17. [Glossary](#17-glossary)

---

## 1. What this app is

SeatPulse is a **seat booking website for concerts**.

A visitor can:

- browse shows,
- open a seat map with **52,224 seats** across 8 demo events,
- pick up to 8 seats,
- **hold** those seats for 5 minutes,
- pay by **card** or **UPI QR**,
- receive a **ticket with a QR code**,
- cancel it and release the seats.

There are three kinds of users:

| Role | Can do |
| --- | --- |
| `user` | Browse, hold, pay, view own tickets, cancel |
| `organizer` | Everything a user can do, plus manage **their own** events |
| `admin` | Everything, plus all events, all bookings, all users, live holds |

The hard part is **not** the pretty UI. The hard part is this sentence:

> **Two people must never be able to buy the same seat.**

Everything interesting in this codebase exists to guarantee that one rule while the site stays fast and live.

---

## 2. The mental model (cinema ticket counter)

Think of a cinema ticket counter.

1. You point at a seat.
2. The clerk puts a **sticky note** on it: *"reserved by you for 5 minutes."*
3. You go to the payment counter.
4. If you pay in time, the sticky note becomes a **sold stamp**.
5. If you walk away, a timer removes the sticky note and the seat is free again.

In this app:

| Cinema | SeatPulse |
| --- | --- |
| Seat | `seats` table row |
| Sticky note | a `hold` row + `status = 'held'` |
| Timer | `expires_at` + a background sweeper |
| Sold stamp | `status = 'sold'` + a `booking` row |
| Clerk | a database transaction |
| "Sorry, taken" | HTTP `409 Conflict` |

The clerk is the important part. If two customers reach for the same seat at the same instant, **the database decides who wins**, not the browser and not JavaScript. That is the core fundamental of this project.

---

## 3. What is used, and why

### 3.1 The stack at a glance

| Layer | Technology | Why it is used |
| --- | --- | --- |
| UI | **React 18 + TypeScript** | Component-based screens, live seat map updates, type safety |
| Build tool | **Vite** | Instant dev server, fast production bundle |
| Routing | **React Router** | Multi-page feel without full page reloads |
| Icons | **Lucide React** | Clean consistent SVG icons |
| Styling | **Hand-written CSS** (`styles.css`) | Full control, design system, no heavy framework |
| API | **Node.js + Express 4** | Small, readable HTTP server |
| Database | **SQLite via `node:sqlite`** | Zero-install, real SQL, real transactions |
| Validation | **Zod** | One schema validates and sanitises every request |
| Auth | **bcryptjs + JWT in an httpOnly cookie** | Password hashing + stateless sessions |
| Realtime | **Server-Sent Events (SSE)** | Push seat changes to every open browser |
| QR codes | **`qrcode` npm package** | Generate a real PNG QR from a `upi://` link |
| Security | **Helmet, express-rate-limit, origin guard** | Headers, throttling, CSRF-style protection |
| Tests | **Node's built-in `node:test`** | No extra test framework needed |

### 3.2 Why these choices (and not the alternatives)

| Decision | Why | Alternative and why not |
| --- | --- | --- |
| SQLite instead of MongoDB | Booking needs **relations and multi-row transactions** (`seat` ↔ `hold` ↔ `booking`). | MongoDB is great for documents, awkward for "claim exactly one row atomically". |
| `node:sqlite` instead of `better-sqlite3` | Built into Node 24, **no native compilation** on Windows. | `better-sqlite3` is excellent but needs a compiler toolchain. |
| JWT in an **httpOnly cookie** | JavaScript cannot read it, so XSS cannot steal the session. | `localStorage` tokens are readable by any injected script. |
| bcrypt | Intentionally slow, salts automatically. | Plain SHA-256 is fast and therefore brute-forceable. |
| Zod | Validate **and** coerce in one place; same rules on every route. | Hand-written `if` checks drift out of sync. |
| SSE instead of WebSocket | Seat updates are **one-way** (server → browser). SSE auto-reconnects and is plain HTTP. | WebSocket is overkill when the client never pushes. |
| TypeScript on the client | Catches API-shape mistakes at compile time. | Plain JS fails at runtime in the browser. |

---

## 4. Run it in 5 minutes

### Requirements

- **Node.js 24+** (needed for `node:sqlite`)
- **npm 10+**

Check:

```bash
node -v
npm -v
```

### Install and start

```bash
npm install
```

Create the environment file:

```bash
# macOS / Linux
cp server/.env.example server/.env

# Windows PowerShell
Copy-Item server/.env.example server/.env
```

Start both the API and the web app:

```bash
npm run dev
```

Open:

- Web app → **http://localhost:5173**
- API → **http://localhost:4000**

The database is created and seeded automatically on first boot.

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| User | `sam@seatpulse.dev` | `Demo@12345` |
| Organizer | `organizer@seatpulse.dev` | `Organizer@12345` |
| Admin | `admin@seatpulse.dev` | `Admin@12345` |

The login page has one-tap buttons that fill these in.

### Test payments

| Card number | Result |
| --- | --- |
| `4242 4242 4242 4242` | Approved |
| `4000 0000 0000 0002` | Declined (hold stays active) |

Use any future expiry like `12/30` and any 3-digit CVC.

### All scripts

```bash
npm run dev          # API + web dev servers
npm run dev:server   # API only
npm run dev:client   # web only
npm run seed         # seed an empty database
npm run seed:reset   # wipe and rebuild demo data
npm run build        # type-check + build the web app
npm start            # production server on :4000 (serves client/dist)
npm test             # 11 backend integration tests
npm run verify       # tests + production build
```

---

## 5. Project map

```
seat booking/
├── package.json               npm workspace root + scripts
├── README.md                  polished project README
├── MASTER_README.md           ← you are here
│
├── client/                    the React web app
│   ├── index.html
│   ├── vite.config.ts
│   ├── public/
│   │   └── posters/           8 local SVG concert posters
│   └── src/
│       ├── main.tsx           React entry point
│       ├── App.tsx            all routes
│       ├── styles.css         the entire design system
│       ├── types.ts           shared TypeScript types
│       ├── components/        Navbar, SeatMap, Guards, Modal…
│       ├── context/           AuthContext, ToastContext
│       ├── hooks/             countdown, SSE stream, document title
│       ├── lib/               api client, formatting, card helpers
│       └── pages/             Home, Events, EventDetail, Checkout,
│                              Booking, Account, Admin pages…
│
└── server/                    the Express API
    ├── .env.example           config template (committed)
    ├── .env                   your local secrets (ignored by git)
    ├── data/                  SQLite file (created at runtime, ignored)
    ├── src/
    │   ├── index.js           bootstrap: migrate → seed → listen
    │   ├── app.js             Express app, middleware, error handler
    │   ├── config.js          env parsing + constants
    │   ├── db.js              connection + transaction helper
    │   ├── schema.sql         tables, indexes, constraints
    │   ├── seed.js            demo users, events and 52,224 seats
    │   ├── worker.js          1-second hold-expiry sweeper
    │   ├── validation.js      Zod middleware
    │   ├── utils.js           ApiError, ISO dates, tokens, helpers
    │   ├── middleware/
    │   │   ├── auth.js        JWT sign/verify, roles
    │   │   └── security.js    origin / CSRF guard
    │   ├── routes/            thin HTTP layer
    │   │   ├── auth.js
    │   │   ├── events.js
    │   │   ├── holds.js
    │   │   ├── bookings.js
    │   │   └── admin.js
    │   └── services/          the real business logic
    │       ├── events.js
    │       ├── holds.js       ← atomic seat claiming
    │       ├── bookings.js    ← payment + ticket
    │       ├── admin.js
    │       ├── live.js        SSE pub/sub
    │       └── upi.js         UPI QR generation
    └── tests/
        └── api.test.js        11 integration tests
```

### The pattern to notice

```
route  →  service  →  database
```

- **Routes** only parse the request and send a response. They are thin.
- **Services** contain the business rules and the transactions.
- **Database** enforces the invariants with constraints.

This separation is why the code is easy to reason about: the route never decides who owns a seat; the service does, inside one transaction.

---

## 6. How one request travels

Example: *"Hold seats A1 and A2."*

```
Browser
  │  POST /api/holds  { eventId: 6, seatIds: [1, 2] }
  │  Cookie: sp_session=<JWT>
  ▼
Express app (server/src/app.js)
  │  helmet → CORS/origin → json → cookies → origin guard
  ▼
Middleware (server/src/middleware/auth.js)
  │  verify JWT → load user → attach req.user
  ▼
Validation (Zod)
  │  eventId must be a positive int, 1–8 seat ids
  ▼
Route (server/src/routes/holds.js)
  │  calls createHold({ userId, eventId, seatIds })
  ▼
Service (server/src/services/holds.js)
  │  BEGIN IMMEDIATE
  │  release expired holds
  │  check event is on sale
  │  check seats are available
  │  INSERT hold
  │  UPDATE seats SET status='held' WHERE status='available'
  │  if any UPDATE changed 0 rows → throw 409
  │  COMMIT
  ▼
SSE (server/src/services/live.js)
  │  publish { seats: [{id, status:'held'}] } to everyone watching
  ▼
Browser
  │  201 { hold: { token, seats, pricing, expiresAt } }
  ▼
UI navigates to checkout and starts a 5-minute countdown
```

Every feature follows this same shape: **request → guard → validate → service → transaction → response → live update**.

---

## 7. The 10 fundamentals (the real learning)

These are the ideas worth understanding. If you can explain all ten, you understand the app.

### Fundamental 1 — Client/server separation and a stable API contract

The browser never touches the database. It only speaks HTTP JSON to `/api/*`.

```
Frontend (React)  ──HTTP JSON──▶  Backend (Express)  ──SQL──▶  SQLite
```

**Why it matters:** you can replace the UI, add a mobile app, or move the database without changing the contract.

**Where to look:** `client/src/lib/api.ts` (one typed client), `server/src/routes/*` (the endpoints).

Good API responses are predictable:

```json
{ "hold": { "token": "…", "seats": [], "pricing": { "totalCents": 630000 } } }
```

Errors are equally predictable:

```json
{ "error": { "message": "That seat was just taken.", "code": "SEATS_UNAVAILABLE" } }
```

---

### Fundamental 2 — Authentication: bcrypt + JWT in an httpOnly cookie

Authentication answers **"who are you?"**

**Step 1 — Hash the password.** Never store plaintext.

```js
const hash = await bcrypt.hash(password, 11);
```

bcrypt is deliberately slow and salted, so a stolen database is expensive to crack.

**Step 2 — Verify on login.**

```js
const ok = await bcrypt.compare(password, user.password_hash);
```

**Step 3 — Issue a JWT.** The token says *"user 7, role user, version 0"*, signed by the server.

```js
jwt.sign(
  { sub: '7', ver: 0, role: 'user' },
  config.jwtSecret,
  { expiresIn: '30d', issuer: 'seatpulse', audience: 'seatpulse-web' },
);
```

**Step 4 — Send it as a cookie, not JSON.**

```js
res.cookie('sp_session', token, {
  httpOnly: true,     // JavaScript cannot read it → XSS cannot steal it
  secure: isProduction, // HTTPS only in production
  sameSite: 'lax',    // blocks most cross-site requests
  path: '/',
  maxAge: days * 24 * 60 * 60 * 1000,
});
```

**Why httpOnly + SameSite?** It removes the two most common token thefts: script injection reading `localStorage`, and cross-site forms reusing a cookie.

**Logout and password change** increment `token_version`. Old tokens no longer match, so every device is logged out at once.

**Where to look:** `server/src/routes/auth.js`, `server/src/middleware/auth.js`, `client/src/context/AuthContext.tsx`.

---

### Fundamental 3 — Authorization: roles and ownership

Authentication is *who you are*. **Authorization** is *what you may do*.

Three layers:

1. **Coarse role check** — only organizers/admins enter `/api/admin`.

```js
router.use(authenticate, requireRole('organizer', 'admin'));
```

2. **Ownership check** — an organizer can only manage their own event.

```js
function canManageEvent(user, event) {
  if (user.role === 'admin') return true;
  if (user.role !== 'organizer') return false;
  return Number(event.organizer_id) === Number(user.id);
}
```

3. **Row-level check** — a booking or hold belongs to the viewer, unless they are staff.

**Rule:** the client hides buttons for UX, but the **server always re-checks**. Hiding a button is not security.

**Where to look:** `server/src/middleware/auth.js`, `server/src/services/bookings.js` (`getBookingForViewer`), `client/src/components/Guards.tsx`.

---

### Fundamental 4 — Input validation with Zod

Every request body and query string is validated **before** it reaches business logic.

```js
const createSchema = z.object({
  eventId: z.coerce.number().int().positive('Choose an event.'),
  seatIds: z.array(z.coerce.number().int().positive())
    .min(1, 'Select at least one seat.')
    .max(config.maxSeatsPerHold, 'You can hold up to 8 seats.'),
});
```

A tiny middleware turns failures into a clean `400`:

```js
const result = schema.safeParse(req.body);
if (!result.success) throw new ApiError(400, result.error.issues[0].message, 'VALIDATION_ERROR');
req.body = result.data; // validated + coerced
```

**Why it matters:** validation is the firewall between untrusted input and your database. It also gives users human messages instead of 500 errors.

**Where to look:** `server/src/validation.js` and the schema at the top of every route file.

---

### Fundamental 5 — Relational data modelling with database constraints

The schema is not just storage; it is a set of **rules the database itself enforces**.

Five main tables:

```
users ─┬─< events (organizer_id)
       ├─< holds
       └─< bookings

events ─┬─< seats
        ├─< holds
        └─< bookings

holds ──< seats (hold_id)
bookings ─< seats (booking_id)
bookings ─< payments
```

Three constraints worth memorising:

**A. A seat's state must match its links.**

```sql
CHECK (
  (status = 'available' AND hold_id IS NULL AND booking_id IS NULL) OR
  (status = 'blocked'   AND hold_id IS NULL AND booking_id IS NULL) OR
  (status = 'held'      AND hold_id IS NOT NULL AND booking_id IS NULL) OR
  (status = 'sold'      AND booking_id IS NOT NULL AND hold_id IS NULL)
)
```

This makes an impossible state — like "sold but no booking" — impossible to insert.

**B. One active hold per user per event.**

```sql
CREATE UNIQUE INDEX idx_holds_one_active
  ON holds(user_id, event_id)
  WHERE status = 'active';
```

A **partial index** only applies to active rows, so past holds do not block new ones.

**C. Money is stored in integer cents.** No floating-point rounding errors.

**Where to look:** `server/src/schema.sql`.

---

### Fundamental 6 — ACID transactions and the race-condition fix (the crown jewel)

Imagine 500,000 people clicking seat A1 at the same second. Two bad outcomes are possible:

- **Double sale** — both payments succeed for one seat.
- **Lost update** — two requests read "available", both write "held", one silently overwrites the other.

**The fix has three parts.**

**Part 1 — One write lock up front.**

```js
db.exec('BEGIN IMMEDIATE');
```

`BEGIN IMMEDIATE` takes the write lock immediately instead of upgrading later. Only one transaction can hold it.

**Part 2 — A conditional UPDATE that checks the old state.**

```js
const claim = db.prepare(
  `UPDATE seats
      SET status = 'held', hold_id = ?
    WHERE id = ? AND event_id = ? AND status = 'available'`
);

for (const id of ids) {
  const changed = claim.run(holdId, id, eventId);
  if (Number(changed.changes) !== 1) {
    throw conflict('Another customer just grabbed one of those seats.', 'SEATS_UNAVAILABLE');
  }
}
```

The `WHERE status = 'available'` is the magic. The database checks *and* writes in one atomic step. If someone else already changed the seat, `changes` is `0` and the whole transaction rolls back.

**Part 3 — All or nothing.**

```js
try {
  const result = fn();
  db.exec('COMMIT');
  return result;
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
```

If seat 2 of 3 fails, seat 1 is released too. No half-held orders.

**The test that proves it** (`server/tests/api.test.js`):

```js
const results = await Promise.all([
  first.req('/holds',  { method: 'POST', body: { eventId, seatIds: [seat.id] } }),
  second.req('/holds', { method: 'POST', body: { eventId, seatIds: [seat.id] } }),
]);
const statuses = results.map(r => r.status).sort();
assert.deepEqual(statuses, [201, 409]); // exactly one winner
```

**Where to look:** `server/src/db.js`, `server/src/services/holds.js`.

---

### Fundamental 7 — Temporary holds and automatic expiry

A hold is a **short reservation** that stops other people from taking your seats while you pay.

Data:

```sql
CREATE TABLE holds (
  token       TEXT NOT NULL UNIQUE,
  user_id     INTEGER NOT NULL,
  event_id    INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active',
  expires_at  TEXT NOT NULL,
  ...
);
```

Two ways expiry is handled:

1. **On read** — if a hold is past `expires_at`, release its seats right there.
2. **Background sweeper** — every second, release expired holds in a batch.

```js
// server/src/worker.js
setInterval(() => releaseExpiredHolds(), 1000);
```

**Why both?** The sweeper keeps the seat map clean even if nobody is looking. The on-read check guarantees correctness at the exact moment of payment.

**Where to look:** `server/src/services/holds.js` (`releaseExpiredHoldsTx`), `server/src/worker.js`, `client/src/hooks/useCountdown.ts`.

---

### Fundamental 8 — Idempotency (safe to retry)

Networks fail. Users double-click. Payment endpoints must be **idempotent**: calling twice produces one result, not two bookings.

```js
if (initial.status === 'completed') {
  const existing = db.prepare(`${BOOKING_JOIN} WHERE b.hold_id = ?`).get(initial.id);
  if (existing) {
    return { alreadyPaid: true, booking: serializeBooking(existing, ...) };
  }
}
```

Also:

- `bookings.hold_id` is `UNIQUE`, so one hold can never produce two bookings.
- The whole purchase is one transaction: booking row + seat updates + payment row together.

**Where to look:** `server/src/services/bookings.js` (`purchaseHold`).

---

### Fundamental 9 — Realtime updates with Server-Sent Events

When someone holds or buys a seat, every other open browser should see it change **without refreshing**.

SSE is a long-lived HTTP response:

```
event: seats
data: {"seats":[{"id":41,"status":"held"}],"at":"2026-12-14T10:00:00.000Z"}
```

Server side, a tiny in-process pub/sub fans out to all watchers of an event:

```js
// server/src/services/live.js
const channels = new Map(); // eventId → Set<response>

export function subscribe(eventId, res) { … }
export function publishSeats(eventId, seats) {
  const frame = `event: seats\ndata: ${JSON.stringify({ seats })}\n\n`;
  for (const res of channels.get(String(eventId))) res.write(frame);
}
```

Client side, one hook:

```ts
const source = new EventSource(`${API_BASE}/events/${slug}/stream`);
source.addEventListener('seats', (event) => {
  const { seats } = JSON.parse(event.data);
  onSeats(seats);
});
```

**Why SSE and not WebSocket?** Updates only flow one way, SSE reconnects automatically, and it works through normal HTTP proxies.

**Scaling note:** this map lives in one Node process. For many servers, replace it with Redis pub/sub; the API stays the same.

**Where to look:** `server/src/services/live.js`, `server/src/routes/events.js`, `client/src/hooks/useEventStream.ts`.

---

### Fundamental 10 — Payments as a state machine, not a button

A payment is not "click and done". It is a carefully ordered state change:

```
hold: active
   │  validate card / generate UPI intent
   ▼
hold: completed  +  booking: confirmed  +  seats: sold  +  payment: paid
```

All four happen in **one transaction**. If any step fails, nothing changes.

Card path:

- validate Luhn + expiry + CVC,
- "decline" if the number ends in `0002`,
- store **only brand + last 4**, never the full number.

UPI path:

- server recalculates the amount from held seats,
- build a `upi://pay?pa=…&am=…` deep link,
- render it as a PNG QR with `qrcode`,
- confirm → same transaction as card.

**Where to look:** `server/src/services/bookings.js`, `server/src/services/upi.js`, `client/src/pages/CheckoutPage.tsx`.

---

## 8. Database design

### Entity relationships

```
┌─────────┐        ┌──────────┐        ┌─────────┐
│  users  │1      *│  events  │1      *│  seats  │
│─────────│────────│──────────│────────│─────────│
│ id      │        │ id       │        │ id      │
│ email   │        │ slug     │        │ event_id│
│ role    │        │ title    │        │ section │
│ hash    │        │ starts_at│        │ row     │
└────┬────┘        │ organizer│        │ status  │
     │             └────┬─────┘        │ price   │
     │                  │              └────┬────┘
     │ 1              1 │                   │
     │ *                *                   │
┌────▼────┐        ┌─────▼────┐             │
│  holds  │1      *│ bookings │1           *│
│─────────│────────│──────────│─────────────┘
│ token   │        │ reference│
│ expires │        │ total    │        ┌──────────┐
│ status  │        │ status   │1      *│ payments │
└─────────┘        └──────────┘────────│──────────│
                                       │ provider │
                                       │ amount   │
                                       └──────────┘
```

### What each table is for

| Table | One row means |
| --- | --- |
| `users` | A person who can sign in |
| `events` | A show with a date, venue and organizer |
| `seats` | One physical seat for one event |
| `holds` | A temporary reservation of seats |
| `bookings` | A confirmed purchase |
| `payments` | The money record for a booking |
| `password_resets` | A one-time password reset token (hashed) |

### Why indexes matter here

Seats are queried constantly by event and section:

```sql
CREATE INDEX idx_seats_event_section
  ON seats(event_id, section, section_order, row_index, seat_number);
```

Without it, loading one section of a 50,000-seat event would scan every seat.

### Database rules are your last line of defence

Application code can have bugs. Constraints cannot be bypassed by a buggy route:

- `UNIQUE(reference)` — no duplicate ticket numbers.
- `UNIQUE(hold_id)` on bookings — no double payment for one hold.
- `FOREIGN KEY … ON DELETE RESTRICT` — can't delete an event with bookings.
- `CHECK` on seat state — impossible states are rejected.

---

## 9. The booking journey, end to end

### Step 1 — Browse

```
GET /api/events?q=&city=&sort=soonest
GET /api/events/:slug
```

Returns the event plus section availability (price range, seats open).

### Step 2 — Open a seat map

```
GET /api/events/:slug/seats?section=Floor%20A
```

Returns seats with `status: available | held | sold | blocked`.

The UI subscribes to:

```
GET /api/events/:slug/stream
```

### Step 3 — Hold seats

```
POST /api/holds
{ "eventId": 6, "seatIds": [101, 102] }
```

Server, inside one transaction:

1. releases expired holds,
2. checks the event is published and not started,
3. checks the seats are free,
4. creates a hold with `expires_at = now + 5 min`,
5. conditionally marks seats `held`,
6. broadcasts the change over SSE.

Response:

```json
{
  "hold": {
    "token": "a1b2…",
    "status": "active",
    "expiresAt": "2026-12-14T10:05:00.000Z",
    "seats": [{ "id": 101, "label": "A1", "priceCents": 300000 }],
    "pricing": { "subtotalCents": 600000, "feeCents": 30000, "totalCents": 630000 }
  }
}
```

### Step 4 — Pay

Card:

```
POST /api/bookings
{ "holdToken": "a1b2…", "method": "card",
  "card": { "number": "4242…", "name": "Sam", "expiry": "12/30", "cvc": "123" } }
```

UPI:

```
GET  /api/holds/:token/upi      → { upiId, payeeName, amountCents, qrDataUrl, deepLink }
POST /api/bookings              { "holdToken": "a1b2…", "method": "upi" }
```

### Step 5 — Ticket

```
GET /api/bookings/:reference
```

Returns the booking with seat labels and a **QR data URL** used on the ticket page.

### Step 6 — Cancel

```
POST /api/bookings/:reference/cancel
```

One transaction: refund the payment, cancel the booking, release the seats, broadcast availability.

---

## 10. Payments: card and UPI QR

### 10.1 Card (sandbox)

What is actually checked:

1. Number length and **Luhn checksum**.
2. Expiry is in the future.
3. CVC length (4 for Amex, 3 otherwise).
4. Decline rule: numbers ending `0002` return `402`.

What is stored:

| Stored | Not stored |
| --- | --- |
| brand (`visa`, `rupay`, …) | full card number |
| last 4 digits | expiry |
| amount, status, provider ref | CVC |

**Why:** PCI-style minimal storage. Even in a demo, the habit matters.

### 10.2 UPI QR (sandbox)

UPI has a standard deep link:

```
upi://pay?pa=payee@bank&pn=Payee%20Name&am=26250.00&cu=INR&tn=Note&tr=Reference
```

| Param | Meaning |
| --- | --- |
| `pa` | payee address (VPA) |
| `pn` | payee name |
| `am` | amount |
| `cu` | currency (`INR`) |
| `tn` | transaction note |
| `tr` | your reference |

The server turns that string into a PNG:

```js
const qrDataUrl = await QRCode.toDataURL(deepLink, {
  width: 340, margin: 1, errorCorrectionLevel: 'M',
});
```

The checkout renders `<img src={qrDataUrl}>`. That is a **real generated QR**, not a screenshot.

**Important honesty:** there is no payment-gateway webhook here. The ticket is issued when the user clicks **Confirm UPI payment**. In production you would:

1. create a payment intent with a PSP,
2. show *their* QR,
3. receive a signed webhook,
4. verify the signature and amount,
5. then complete the booking.

The code is structured so that step 5 is the same `purchaseHold` transaction.

**Config:**

```env
UPI_ID=your-vpa@bank
UPI_NAME=Your Name
```

Committed defaults are generic (`seatpulse@upi`) so no personal VPA is published.

---

## 11. Security model

| Threat | Defence | Where |
| --- | --- | --- |
| Stolen passwords | bcrypt hashing, never plaintext | `routes/auth.js` |
| Session theft via XSS | httpOnly cookie | `middleware/auth.js` |
| CSRF | SameSite cookie + origin guard | `middleware/security.js` |
| SQL injection | Parameterised queries only | all services |
| Malicious input | Zod schemas + length limits | every route |
| Brute force | login lockout + rate limits | `routes/auth.js`, `app.js` |
| Clickjacking | `frame-ancestors 'none'` | `app.js` |
| MIME sniffing | Helmet `nosniff` | `app.js` |
| Leaking stack traces | central error handler | `app.js` |
| Privilege escalation | server-side role + ownership checks | `middleware/auth.js` |
| Old sessions after password change | `token_version` bump | `routes/auth.js` |
| Committing secrets | `.gitignore` excludes `.env` | `.gitignore` |

Two rules to remember:

1. **Never trust the client.** The UI can be modified; the server cannot be bypassed.
2. **Defence in depth.** Validation, service checks, and database constraints all say no independently.

---

## 12. Testing

Run:

```bash
npm test
```

The suite boots the **real Express app** against a temporary SQLite database and covers 11 behaviours:

1. health + public event listings,
2. registration, duplicate email, weak password, logout,
3. unauthenticated hold attempts,
4. **concurrent holds on one seat** (exactly one wins),
5. hold expiry releases seats,
6. declined card keeps the hold active,
7. **UPI QR generation, UPI payment, idempotency, ticket QR, cancellation**,
8. card success stores only brand + last 4,
9. missing/invalid card details rejected,
10. guest / organizer / admin boundaries,
11. admin event creation + 50,000-seat cap.

The most valuable test is #4. It is the direct proof of the core invariant.

**Why integration tests instead of only unit tests?** Because the bug we care about lives in the interaction between HTTP, transactions and SQL. A unit test with a fake database would not catch it.

---

## 13. Build it from zero — 12 steps

If you had to rebuild this from an empty folder, this is the order that works.

### Step 1 — Set up the workspace

```bash
mkdir seat-booking && cd seat-booking
npm init -y
npm pkg set workspaces[0]=server workspaces[1]=client
```

### Step 2 — Create the server

```bash
mkdir -p server/src
cd server && npm init -y
npm i express helmet compression cookie-parser express-rate-limit \
      jsonwebtoken bcryptjs zod qrcode
npm i -D nodemon
```

Add `"type": "module"` and a `dev` script.

### Step 3 — Design the schema first

Write `server/src/schema.sql` before any route. Tables, foreign keys, `CHECK`, unique indexes.

**Why first?** The data model decides what is easy and what is impossible. Getting seat state wrong later is painful.

### Step 4 — Add the database layer

`db.js`:

- open the file,
- enable WAL and foreign keys,
- expose `transaction(fn)` with `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.

### Step 5 — Build the Express skeleton

`app.js`:

- Helmet, CORS, JSON, cookies,
- request logging,
- `/api/health`,
- route mounting,
- one central error handler.

### Step 6 — Authentication

`routes/auth.js`:

- register → hash → insert,
- login → compare → JWT → cookie,
- `/me` → verify,
- logout → clear cookie + bump token version.

### Step 7 — Events and seats (read side)

Seed 8 events with generated seats. Add:

- list events,
- event detail + section summary,
- seats by section.

### Step 8 — The hold transaction (write side)

This is the heart. Implement `createHold` exactly as in Fundamental 6:

1. `BEGIN IMMEDIATE`,
2. sweep expired,
3. validate availability,
4. insert hold,
5. conditional `UPDATE … WHERE status='available'`,
6. rollback on conflict.

Write the concurrency test **now**, not later.

### Step 9 — Payments and bookings

`purchaseHold`:

- validate card or mark UPI,
- check the hold is active and unexpired,
- compute subtotal + fee,
- insert booking,
- mark seats `sold`,
- insert payment,
- complete the hold.

Make it idempotent.

### Step 10 — Realtime

`live.js` with `subscribe` / `publishSeats`.
SSE route with heartbeat. Client `EventSource` hook.

### Step 11 — Build the React app

Order of pages:

1. layout + navbar,
2. events list,
3. event detail + seat map,
4. login / signup,
5. checkout,
6. ticket,
7. account + bookings,
8. admin studio.

Wire every page to `lib/api.ts`. Add loading, empty and error states as you go.

### Step 12 — Harden and verify

- rate limits,
- origin guard,
- CSP,
- validation on every route,
- `.gitignore` for `.env` and the database,
- `npm test`,
- `npm run build`,
- production `npm start`.

---

## 14. Reading order for the code

If you want to understand the app by reading it, use this order.

| Order | File | Why |
| --- | --- | --- |
| 1 | `server/src/schema.sql` | The data model and its rules |
| 2 | `server/src/db.js` | How transactions actually work |
| 3 | `server/src/services/holds.js` | The atomic seat claim |
| 4 | `server/src/services/bookings.js` | Payment + idempotency |
| 5 | `server/src/middleware/auth.js` | JWT and roles |
| 6 | `server/src/routes/*.js` | How HTTP maps to services |
| 7 | `server/tests/api.test.js` | The behaviours that must hold |
| 8 | `client/src/lib/api.ts` | The client/server contract |
| 9 | `client/src/pages/EventDetailPage.tsx` | Seat selection UX |
| 10 | `client/src/pages/CheckoutPage.tsx` | Card + UPI UI |
| 11 | `client/src/styles.css` | The design system |

---

## 15. What to say in an interview

Short version:

> "SeatPulse is a full-stack seat booking platform. The interesting problem is preventing double sales under concurrency. I solved it with SQLite `BEGIN IMMEDIATE` transactions and conditional `UPDATE … WHERE status='available'` claims, so the database picks exactly one winner and rolls back the rest. Holds expire after five minutes via a background sweeper, payments are idempotent, and seat changes stream to every browser over SSE. The stack is React + TypeScript + Vite on the front end and Express + `node:sqlite` on the back end, with JWT httpOnly cookies, bcrypt, Zod validation, and 11 integration tests including a concurrent-hold race test."

Then be ready to explain:

- **Why not just check `if (seat.status === 'available')`?** Because between the check and the write, another request can change it. The condition must be part of the write.
- **Why `BEGIN IMMEDIATE`?** To take the write lock up front and avoid upgrade deadlocks.
- **Why httpOnly cookies?** XSS can't read them.
- **Why integer cents?** Floating point money rounds wrong.
- **Why SSE over WebSocket?** One-way updates, simpler, auto-reconnect.
- **How would you scale to 500k users?** Shard by event, Redis Lua for the claim, cache the seat map, queue at the edge, batch expiry, idempotent PSP webhooks. (The README has the six-bullet design note.)

---

## 16. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `node:sqlite` not found | Node too old | Use Node 24+ (`node -v`) |
| Port 4000 already in use | Another server running | Stop it, or set `PORT` in `server/.env` |
| Seats look stale | SSE disconnected | Check the "live/offline" badge; refresh |
| Login says locked | 5 failed attempts | Wait 15 minutes or restart the server |
| Empty seat map | Database not seeded | `npm run seed:reset` |
| `npm start` shows JSON | No production build | `npm run build` first |
| QR does not render | UPI not configured | Set `UPI_ID` / `UPI_NAME` in `server/.env` |
| Unexpected 403 | Origin mismatch | Set `CLIENT_ORIGIN` to your web URL |

---

## 17. Glossary

| Term | Meaning |
| --- | --- |
| **API** | The JSON endpoints the frontend calls |
| **JWT** | A signed token proving who you are |
| **bcrypt** | Slow password hashing algorithm |
| **httpOnly** | Cookie flag that hides the cookie from JavaScript |
| **CORS** | Rules for which origins may call the API |
| **CSRF** | A malicious site making requests with your cookie |
| **Zod** | TypeScript-friendly runtime validation library |
| **Transaction** | A group of database writes that succeed or fail together |
| **ACID** | Atomic, Consistent, Isolated, Durable |
| **Race condition** | Two requests interfering because of timing |
| **Idempotent** | Safe to repeat without changing the outcome |
| **Hold** | A temporary reservation with an expiry |
| **SSE** | Server-Sent Events, one-way live updates over HTTP |
| **VPA** | UPI address, e.g. `name@bank` |
| **Luhn** | Checksum used to validate card numbers |
| **RBAC** | Role-Based Access Control |
| **CSP** | Content Security Policy, restricts what a page may load |
| **WAL** | SQLite write-ahead log, better read/write concurrency |
| **Partial index** | An index that only covers rows matching a `WHERE` clause |

---

## The one-sentence summary

> **SeatPulse is a React + Express + SQLite app where the database, not the UI, decides who gets a seat — using transactions, conditional writes, expiring holds and idempotent payments.**

If you understand that sentence and can point to the code that proves it, you understand the whole build.

---

*For the shorter, presentation-style project documentation, see [`README.md`](./README.md).*
