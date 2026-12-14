# SeatPulse — Concert Seat Booking

A production-style, full-stack seat booking platform for live shows. Browse an event, open a live 50,000-seat map, hold seats for five minutes, pay by **card or UPI QR**, and receive a scannable ticket — without a seat ever being sold twice.

> **New here?** Read **[`MASTER_README.md`](./MASTER_README.md)** — a single master guide that explains what the app is, what it is built with, how every piece works, and the core engineering fundamentals behind it.

> **Sandbox project.** No real payment gateway is contacted. Cards are simulated locally and the UPI QR is a demo checkout. See [Payments](#payments) before using a real UPI ID.

---

## Highlights

- **Live seat maps** with available / selected / held / sold states, section tabs, zoom and live updates over Server-Sent Events (SSE).
- **Atomic temporary holds** — seats are reserved with `BEGIN IMMEDIATE` transactions and guarded `UPDATE … WHERE status = 'available'` claims. Holds expire automatically after five minutes.
- **Card + UPI QR checkout** — sandbox cards with success/decline paths, plus a dynamically generated UPI payment QR.
- **Role-based access** — guests book, organizers manage their own shows, admins manage the platform.
- **Real ticket lifecycle** — QR ticket, booking reference, cancellation/refund, and seat release.
- **Admin studio** — revenue and sales charts, event CRUD with seating builders, booking browser, live holds, user roles and suspensions.
- **Defensive backend** — JWT in an httpOnly cookie, bcrypt hashing, Zod validation, Helmet CSP, origin checks, rate limiting, parameterised SQL and database invariants.
- **46,000+ lines? No — lean and readable** — Express + `node:sqlite` on the server, React + TypeScript + Vite on the client. No native build step.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Client | React 18, TypeScript, Vite, React Router, Lucide icons, hand-written CSS |
| Server | Node.js 20.11+, Express 4, `node:sqlite` (built into Node 24), Zod |
| Auth | JWT (`jsonwebtoken`) in an httpOnly, SameSite=Lax cookie; bcryptjs |
| Realtime | Server-Sent Events (`/api/events/:slug/stream`) |
| Payments | Sandbox card simulation + sandbox UPI QR (`qrcode`) |
| Tests | Node's built-in test runner (`node --test`) |

The project is an npm workspace with two packages: `server/` and `client/`.

---

## Quick start

Requirements: **Node.js 24+** (for the built-in `node:sqlite` module) and npm 10+.

```bash
npm install
cp server/.env.example server/.env        # Windows: Copy-Item server/.env.example server/.env
npm run seed:reset                        # optional: rebuild demo data
npm run dev
```

Open **http://localhost:5173**. The API runs on **http://localhost:4000**.

`npm run dev` starts both processes. On first boot the server also seeds demo data automatically if the database is empty.

### Demo accounts

| Role | Email | Password | What it can do |
| --- | --- | --- | --- |
| Guest | `sam@seatpulse.dev` | `Demo@12345` | Browse, hold, pay, manage own tickets |
| Organizer | `organizer@seatpulse.dev` | `Organizer@12345` | Everything above + manage own events/bookings |
| Admin | `admin@seatpulse.dev` | `Admin@12345` | Everything + all events, users, holds, platform stats |

The sign-in page has one-tap buttons that fill these credentials.

### Useful scripts

```bash
npm run dev          # API + Vite dev server
npm run dev:server   # API only (watch mode)
npm run dev:client   # Vite only
npm run seed         # seed if the database is empty
npm run seed:reset   # wipe and rebuild all demo data
npm test             # backend integration tests
npm run build        # type-check and build the client
npm start            # production server on :4000 (serves client/dist)
npm run verify       # tests + production build
```

---

## Payments

### Card (sandbox)

Open checkout from a seat hold and choose **Card**.

| Card number | Result |
| --- | --- |
| `4242 4242 4242 4242` | Approved |
| `4000 0000 0000 0002` | Declined — the hold stays active |
| Any other Luhn-valid number | Approved |

Use any future expiry (`12/30`) and a 3-digit CVC (4 digits for Amex). The client validates the form; the server validates it again. Only the brand and last four digits are stored.

### UPI QR (sandbox)

Choose **UPI QR** at checkout. The server calculates the amount from the held seats and returns a `upi://pay` deep link rendered as a QR code. The customer scans it, then confirms the sandbox payment to issue the ticket.

Configure the payee in `server/.env`:

```env
UPI_ID=your-vpa@bank
UPI_NAME=Your Name
```

If these are omitted the server falls back to `seatpulse@upi` / `SeatPulse Demo`.

> **Important:** there is no PSP callback in this demo, so the QR is displayed for realism and the ticket is issued when the customer clicks **Confirm UPI payment**. If you point `UPI_ID` at a real VPA, a real payment app can send real money to it. Use a demo/test VPA unless you intend to receive payments, and add a gateway webhook before treating UPI as production-ready.

---

## Architecture

```
seat booking/
├── client/                    React + TypeScript + Vite
│   ├── public/posters/        Local SVG show posters
│   └── src/
│       ├── components/        Layout, seat map, badges, modals, guards…
│       ├── context/           Auth + toast providers
│       ├── hooks/             Countdown, SSE, debounce, document title
│       ├── lib/               API client, formatting, card validation
│       ├── pages/             Public, auth, account and admin screens
│       └── styles.css         Design system + responsive/print styles
├── server/                    Express API
│   ├── data/                  SQLite database (created at runtime)
│   ├── src/
│   │   ├── middleware/        JWT auth, roles, origin/CSRF guard
│   │   ├── routes/            auth, events, holds, bookings, admin
│   │   ├── services/          holds, bookings, events, admin, SSE, UPI
│   │   ├── schema.sql         Tables, indexes and CHECK invariants
│   │   ├── seed.js            Demo users, 8 events, 52,224 seats
│   │   └── index.js           Bootstrap + expiry worker
│   └── tests/                 API integration tests
└── package.json               Workspace scripts
```

### Booking flow

1. `GET /api/events/:slug` returns the event and section availability.
2. `GET /api/events/:slug/seats?section=…` returns one section's seat map.
3. `POST /api/holds` atomically claims the selected seats and starts a five-minute timer.
4. `GET /api/holds/:token/upi` builds the UPI QR (or the client renders the card form).
5. `POST /api/bookings` validates the hold inside a transaction, marks seats `sold`, records a payment and returns a booking + QR ticket.
6. `POST /api/bookings/:reference/cancel` releases seats and records a sandbox refund (outside the 24-hour cutoff).
7. Expired holds are released by a one-second background sweeper and on read.

### Data invariants

- A seat is `available`, `held`, `sold` or `blocked`; a `CHECK` constraint ties each state to the correct `hold_id` / `booking_id`.
- A partial unique index allows only one active hold per user per event.
- Seat claims use a conditional `UPDATE` and verify `changes === 1`.
- Payment creation is idempotent: repeating a request for a completed hold returns the existing booking.
- Cancellation and refund happen in one transaction; seats return to `available`.

---

## API

Base URL: `/api`. Authentication uses the `sp_session` httpOnly cookie (Bearer tokens are also accepted).

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | — | Liveness + database check |
| `POST` | `/auth/register` | — | Create an account |
| `POST` | `/auth/login` | — | Sign in (throttled after 5 failures) |
| `POST` | `/auth/logout` | optional | Invalidate the session token |
| `GET` | `/auth/me` | user | Current profile |
| `PATCH` | `/auth/profile` | user | Update name / avatar hue |
| `POST` | `/auth/change-password` | user | Change password |
| `POST` | `/auth/forgot-password` | — | Create a reset token (demo link in dev) |
| `POST` | `/auth/reset-password` | — | Consume a reset token |
| `GET` | `/events` | — | Search/filter/sort/paginate published shows |
| `GET` | `/events/:slug` | optional | Event detail + sections + viewer hold |
| `GET` | `/events/:slug/seats` | optional | Seats in one section |
| `GET` | `/events/:slug/stream` | — | SSE stream of seat changes |
| `POST` | `/holds` | user | Atomically hold up to 8 seats |
| `GET` | `/holds/active` | user | Current user's live hold |
| `GET` | `/holds/:token` | owner | Hold details, pricing, expiry |
| `GET` | `/holds/:token/upi` | owner | UPI deep link + QR data URL |
| `DELETE` | `/holds/:token` | owner | Release held seats |
| `POST` | `/bookings` | user | Pay for a hold by `card` or `upi` |
| `GET` | `/bookings` | user | My bookings |
| `GET` | `/bookings/:reference` | owner/staff | Booking + QR ticket |
| `POST` | `/bookings/:reference/cancel` | owner/staff | Cancel + refund + release seats |
| `GET` | `/admin/stats` | organizer/admin | Dashboard metrics |
| `GET` | `/admin/events` | organizer/admin | Event list |
| `POST` | `/admin/events` | organizer/admin | Create event + generate seats |
| `GET` | `/admin/events/:id` | organizer/admin | Event + sections |
| `PATCH` | `/admin/events/:id` | organizer/admin | Update/publish/cancel |
| `DELETE` | `/admin/events/:id` | organizer/admin | Delete an event with no bookings |
| `GET` | `/admin/bookings` | organizer/admin | Booking browser |
| `GET` | `/admin/holds` | organizer/admin | Live holds |
| `GET` | `/admin/users` | admin | User list |
| `PATCH` | `/admin/users/:id` | admin | Change role / suspend |

Errors use a consistent shape:

```json
{ "error": { "message": "That seat was just taken.", "code": "SEATS_UNAVAILABLE", "details": { "seats": [] } } }
```

---

## Security notes

- Passwords are hashed with bcrypt; plaintext never touches the database.
- Sessions are JWTs in `httpOnly`, `SameSite=Lax` cookies; production sets `Secure`.
- Every request with an `Origin` header is checked against `CLIENT_ORIGIN` / the request host, blocking cross-site writes.
- Helmet sets a strict CSP, `frame-ancestors 'none'`, nosniff and HSTS in production.
- Rate limits protect the API (500/min) and auth endpoints (120/15 min); login failures lock temporarily after five attempts.
- Zod schemas validate and coerce every body and query; SQL is fully parameterised.
- Role checks live on the server; client guards are only for UX.
- Logout and password changes bump `token_version`, invalidating older cookies.
- Suspending a user releases their holds immediately.
- `JWT_SECRET` is required to be strong in production (`NODE_ENV=production` refuses the dev default).

---

## Tests

```bash
npm test
```

The suite boots the real Express app against a temporary SQLite database and covers:

- health, event listings and seat maps
- registration, duplicate email, weak passwords and logout
- unauthenticated access
- **concurrent hold attempts on the same seat** (exactly one succeeds)
- hold expiry and automatic seat release
- declined cards and hold preservation
- UPI QR generation, UPI payment, idempotency, ticket QR and cancellation
- card payment + masked storage
- validation of missing/invalid card details
- guest / organizer / admin authorization boundaries
- admin event creation, seat generation and the 50,000-seat cap

---

## Scaling to 50,000 seats and 500,000 bookers in 10 minutes

The demo intentionally runs on one process and SQLite for zero-setup reproducibility. A production deployment at that scale would keep the same seat-state model but change the infrastructure underneath it. Design note:

- **Shard inventory by event.** Every event owns an independent seat map and a single writer/queue (e.g. Redis Lua or a Postgres row-locked partition). 500k bookers spread across shows contend per event, not globally; a hot 50k-seat on-sale is one shard, not a platform-wide lock.
- **Keep the seat claim atomic and single-owner.** Use a conditional claim (`UPDATE … WHERE id = ? AND status = 'available'`, or Redis `SET seat:{id} hold:{id} NX PX 300000`) and verify one winner. Persist a database `CHECK`/unique-active-hold invariant so application bugs cannot create double sales.
- **Serve reads from a cached seat-map projection.** Cache event summaries and section counts in Redis/CDN; stream compact deltas over SSE/WebSocket and let clients apply them. A 50k-seat section map is a few MB — paginate by section, compress, and only invalidate the affected section/version.
- **Admit and queue before the database.** Put a virtual waiting room / token bucket at the edge for the first minutes of an on-sale, cap per-user and per-IP request rates, attach idempotency keys to hold/payment calls, and shed excess traffic with `429` + retry hints instead of letting it reach the write path.
- **Expire holds in batches, not one by one.** Keep a sorted set / partial index on `expires_at`, pop due holds in chunks, and release seats with a single transaction per batch. Re-check expiry inside the payment transaction so a hold cannot be paid after its deadline.
- **Make money idempotent and observable.** One payment intent per hold, a unique PSP/provider reference, and booking + seat sale + payment row in one transaction (webhook retries return the same result). Track hold rate, hold→paid conversion, seat-conflict rate, queue depth and p99 latency; load-test with k6 at the target rate and fail over to a read-only/queue page when write latency degrades.

For a real deployment, swap SQLite for Postgres (or an event-sourced seat service) and put Redis in front of the hot inventory; the API contract and invariants in this repo stay the same.

---

## Environment variables

Copy `server/.env.example` to `server/.env`.

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed browser origin |
| `DB_PATH` | `./data/seatpulse.db` | SQLite file, relative to `server/` |
| `JWT_SECRET` | dev fallback | Must be long/random in production |
| `HOLD_TTL_SECONDS` | `300` | Hold window |
| `HOLD_SWEEP_INTERVAL_MS` | `1000` | Expiry worker cadence |
| `SEED_ON_START` | `true` | Seed an empty database at boot |
| `BCRYPT_ROUNDS` | `11` | Password hashing cost |
| `COOKIE_NAME` | `sp_session` | Session cookie |
| `SESSION_DAYS` / `REMEMBER_DAYS` | `1` / `30` | Cookie lifetimes |
| `UPI_ID` | `seatpulse@upi` | Payee VPA encoded in the QR |
| `UPI_NAME` | `SeatPulse Demo` | Payee display name |

---

## Production checklist

1. Set `NODE_ENV=production`, a strong `JWT_SECRET`, and `CLIENT_ORIGIN`.
2. Point `DB_PATH` at persistent storage (or replace SQLite with Postgres for scale).
3. Configure `UPI_ID` / `UPI_NAME` or remove the UPI tab if you are not using it.
4. Run `npm run build`, then `npm start` (the server serves `client/dist` and the API).
5. Put the app behind HTTPS and a reverse proxy; keep the SSE route uncompressed and raise proxy timeouts.
6. Back up the database and monitor hold conflicts, payment failures and 429 rates.

---

Built as a full-stack engineering showcase — React, Express, SQLite, SSE and an insistence that a seat can only belong to one person.
