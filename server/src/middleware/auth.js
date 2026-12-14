import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDb } from '../db.js';
import { ApiError, publicUser } from '../utils.js';

export function signSession(user, remember = false) {
  const days = remember ? config.rememberDays : config.sessionDays;
  return jwt.sign(
    { sub: String(user.id), ver: user.token_version ?? user.tokenVersion ?? 0, role: user.role },
    config.jwtSecret,
    { expiresIn: `${days}d`, issuer: 'seatpulse', audience: 'seatpulse-web' },
  );
}

export function cookieOptions(remember = false) {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: (remember ? config.rememberDays : config.sessionDays) * 24 * 60 * 60 * 1000,
  };
}

export function setSessionCookie(res, token, remember = false) {
  res.cookie(config.cookieName, token, cookieOptions(remember));
}

export function clearSessionCookie(res) {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
  });
}

function extractToken(req) {
  const cookieToken = req.cookies?.[config.cookieName];
  if (cookieToken) return cookieToken;
  const header = req.get('authorization');
  if (header && /^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, '');
  return null;
}

function resolveUser(req) {
  const token = extractToken(req);
  if (!token) return null;

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, {
      issuer: 'seatpulse',
      audience: 'seatpulse-web',
    });
  } catch {
    return null;
  }

  const row = getDb()
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(Number(payload.sub));

  if (!row) return null;
  if (!row.is_active) return null;
  if (Number(payload.ver) !== row.token_version) return null;
  return row;
}

export function optionalAuth(req, _res, next) {
  const row = resolveUser(req);
  if (row) {
    req.userRow = row;
    req.user = publicUser(row);
  }
  next();
}

export function authenticate(req, _res, next) {
  const row = resolveUser(req);
  if (!row) {
    return next(new ApiError(401, 'Please sign in to continue.', 'AUTH_REQUIRED'));
  }
  req.userRow = row;
  req.user = publicUser(row);
  return next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(401, 'Please sign in to continue.', 'AUTH_REQUIRED'));
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have access to this area.', 'FORBIDDEN'));
    }
    return next();
  };
}

export function canManageEvent(user, event) {
  if (!user || !event) return false;
  if (user.role === 'admin') return true;
  return user.role === 'organizer' && Number(event.organizer_id) === Number(user.id);
}
