import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb } from '../db.js';
import { authenticate, clearSessionCookie, optionalAuth, setSessionCookie, signSession } from '../middleware/auth.js';
import { validate } from '../validation.js';
import { ApiError, asyncHandler, nowIso, publicUser, randomToken, sha256 } from '../utils.js';

const router = express.Router();

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.')
  .max(160, 'Email is too long.');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be 72 characters or fewer.')
  .regex(/[A-Za-z]/, 'Password must include a letter.')
  .regex(/[0-9]/, 'Password must include a number.');

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your full name.')
    .max(80, 'Name is too long.')
    .regex(/^[\p{L}\p{M} .'-]+$/u, 'Name contains unsupported characters.'),
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Please accept the terms to create an account.' }),
  }),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(72),
  remember: z.boolean().optional().default(false),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.').max(80, 'Name is too long.'),
  avatarHue: z.number().int().min(0).max(360).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: passwordSchema,
});

const forgotSchema = z.object({ email: emailSchema });
const resetSchema = z.object({
  token: z.string().min(20, 'This reset link is invalid.'),
  password: passwordSchema,
});

const loginAttempts = new Map();
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

function failureKey(email) {
  return email.toLowerCase();
}

function assertNotThrottled(email) {
  const entry = loginAttempts.get(failureKey(email));
  if (!entry) return;
  if (entry.lockedUntil && entry.lockedUntil > Date.now()) {
    const minutes = Math.ceil((entry.lockedUntil - Date.now()) / 60_000);
    throw new ApiError(
      429,
      `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      'ACCOUNT_LOCKED',
    );
  }
  if (entry.lockedUntil && entry.lockedUntil <= Date.now()) {
    loginAttempts.delete(failureKey(email));
  }
}

function recordFailure(email) {
  const key = failureKey(email);
  const entry = loginAttempts.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOCK_MS;
    entry.count = 0;
  }
  loginAttempts.set(key, entry);
}

router.post(
  '/register',
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { name, email, password } = req.body;

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_TAKEN');
    }

    const hash = await bcrypt.hash(password, config.bcryptRounds);
    const now = nowIso();
    const hue = Math.floor(Math.random() * 360);
    const result = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, role, avatar_hue, created_at)
         VALUES (?, ?, ?, 'user', ?, ?)`,
      )
      .run(name, email, hash, hue, now);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
    const token = signSession(user, false);
    setSessionCookie(res, token, false);
    res.status(201).json({ user: publicUser(user) });
  }),
);

router.post(
  '/login',
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { email, password, remember } = req.body;
    assertNotThrottled(email);

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const valid = user ? await bcrypt.compare(password, user.password_hash) : false;

    if (!user || !valid) {
      recordFailure(email);
      throw new ApiError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
    }
    if (!user.is_active) {
      throw new ApiError(403, 'This account has been suspended. Contact support.', 'ACCOUNT_DISABLED');
    }

    loginAttempts.delete(failureKey(email));
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), user.id);

    const token = signSession(user, remember);
    setSessionCookie(res, token, remember);
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    res.json({ user: publicUser(fresh) });
  }),
);

router.post('/logout', optionalAuth, (req, res) => {
  if (req.userRow) {
    getDb().prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(req.userRow.id);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

router.patch(
  '/profile',
  authenticate,
  validate(profileSchema),
  (req, res) => {
    const { name, avatarHue } = req.body;
    getDb()
      .prepare('UPDATE users SET name = ?, avatar_hue = COALESCE(?, avatar_hue) WHERE id = ?')
      .run(name, avatarHue ?? null, req.user.id);
    const fresh = getDb().prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: publicUser(fresh) });
  },
);

router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { currentPassword, newPassword } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) {
      throw new ApiError(400, 'Your current password is incorrect.', 'INVALID_PASSWORD');
    }
    if (currentPassword === newPassword) {
      throw new ApiError(400, 'Choose a password different from your current one.', 'SAME_PASSWORD');
    }

    const hash = await bcrypt.hash(newPassword, config.bcryptRounds);
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(
      hash,
      user.id,
    );

    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    setSessionCookie(res, signSession(fresh, false), false);
    res.json({ ok: true, user: publicUser(fresh) });
  }),
);

router.post(
  '/forgot-password',
  validate(forgotSchema),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { email } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

    const response = {
      ok: true,
      message: 'If an account exists for that email, a reset link has been created.',
    };

    if (user) {
      const token = randomToken(32);
      const now = nowIso();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

      db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, user.id);
      db.prepare(
        'INSERT INTO password_resets (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)',
      ).run(user.id, sha256(token), expiresAt, now);

      const resetUrl = `${config.clientOrigin}/reset-password?token=${token}`;
      console.info(`[auth] Password reset for ${email}: ${resetUrl}`);

      // There is no mail provider in this sandbox. Exposing the link makes the
      // flow demonstrable; it is never returned in production.
      if (!config.isProduction) {
        response.demoResetUrl = resetUrl;
      }
    }

    res.json(response);
  }),
);

router.post(
  '/reset-password',
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { token, password } = req.body;
    const tokenHash = sha256(token);
    const row = db
      .prepare(
        `SELECT pr.*, u.id AS uid FROM password_resets pr
         JOIN users u ON u.id = pr.user_id
         WHERE pr.token_hash = ? AND pr.used_at IS NULL AND pr.expires_at > ?`,
      )
      .get(tokenHash, nowIso());

    if (!row) {
      throw new ApiError(400, 'This reset link is invalid or has expired.', 'INVALID_RESET_TOKEN');
    }

    const hash = await bcrypt.hash(password, config.bcryptRounds);
    const now = nowIso();
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(hash, row.uid);
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now, row.id);
    clearSessionCookie(res);

    res.json({ ok: true, message: 'Password updated. You can sign in with your new password.' });
  }),
);

export default router;
