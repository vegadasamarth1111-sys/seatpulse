import { config } from '../config.js';
import { ApiError } from '../utils.js';

const DEFAULT_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  config.clientOrigin,
]);

export function isAllowedOrigin(origin, req) {
  if (!origin) return true;
  if (DEFAULT_ORIGINS.has(origin)) return true;
  const self = `${req.protocol}://${req.get('host')}`;
  return origin === self;
}

/**
 * Cookie-authenticated APIs need a small CSRF defence. SameSite=Lax already
 * blocks cross-site POSTs; this additionally rejects unexpected browser
 * origins on every state-changing request.
 */
export function verifyOrigin(req, _res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser clients and server-to-server calls
  if (isAllowedOrigin(origin, req)) return next();
  return next(new ApiError(403, 'Request origin is not allowed.', 'BAD_ORIGIN'));
}
