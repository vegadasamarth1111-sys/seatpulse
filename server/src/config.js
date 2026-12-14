import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '..');
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');

dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

function intFromEnv(name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = process.env[name];
  const parsed = raw === undefined ? NaN : Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function resolveDbPath(value) {
  if (!value) return path.join(SERVER_ROOT, 'data', 'seatpulse.db');
  if (path.isAbsolute(value)) return value;
  return path.resolve(SERVER_ROOT, value);
}

const devSecret = crypto
  .createHash('sha256')
  .update('seatpulse-development-only-secret')
  .digest('hex');

const jwtSecret = process.env.JWT_SECRET && process.env.JWT_SECRET !== 'replace-this-with-a-long-random-secret'
  ? process.env.JWT_SECRET
  : devSecret;

if (isProduction && jwtSecret === devSecret) {
  throw new Error('JWT_SECRET must be configured with a strong secret in production.');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction,
  isTest,
  port: intFromEnv('PORT', 4000, { min: 1, max: 65535 }),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  dbPath: resolveDbPath(process.env.DB_PATH),
  dataDir: path.join(SERVER_ROOT, 'data'),
  clientDist: path.join(PROJECT_ROOT, 'client', 'dist'),
  jwtSecret,
  holdTtlSeconds: intFromEnv('HOLD_TTL_SECONDS', 300, { min: 1, max: 60 * 60 }),
  holdSweepIntervalMs: intFromEnv('HOLD_SWEEP_INTERVAL_MS', 1000, { min: 100, max: 60_000 }),
  seedOnStart: process.env.SEED_ON_START !== 'false',
  bcryptRounds: intFromEnv('BCRYPT_ROUNDS', 11, { min: 4, max: 14 }),
  cookieName: process.env.COOKIE_NAME || 'sp_session',
  sessionDays: intFromEnv('SESSION_DAYS', 1, { min: 1, max: 90 }),
  rememberDays: intFromEnv('REMEMBER_DAYS', 30, { min: 1, max: 365 }),
  feeRate: 0.05,
  maxSeatsPerHold: 8,
  maxSeatsPerEvent: 50_000,
  cancelWindowHours: 24,
  upi: {
    id: (process.env.UPI_ID || 'seatpulse@upi').trim(),
    name: (process.env.UPI_NAME || 'SeatPulse Demo').trim(),
  },
};

export const DEMO_ACCOUNTS = [
  { role: 'admin', name: 'Aarav Mehta', email: 'admin@seatpulse.dev', password: 'Admin@12345' },
  { role: 'organizer', name: 'Nisha Rao', email: 'organizer@seatpulse.dev', password: 'Organizer@12345' },
  { role: 'user', name: 'Sam Kapoor', email: 'sam@seatpulse.dev', password: 'Demo@12345' },
];
