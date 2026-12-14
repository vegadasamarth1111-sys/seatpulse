import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { getDb } from './db.js';
import { isAllowedOrigin, verifyOrigin } from './middleware/security.js';
import { ApiError } from './utils.js';
import authRoutes from './routes/auth.js';
import eventRoutes from './routes/events.js';
import holdRoutes from './routes/holds.js';
import bookingRoutes from './routes/bookings.js';
import adminRoutes from './routes/admin.js';

function requestLogger(req, res, next) {
  if (req.path.endsWith('/stream') || req.path === '/api/health') return next();
  const started = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - started;
    console.log(`${req.method} ${req.originalUrl} → ${res.statusCode} (${ms}ms)`);
  });
  return next();
}

function rateLimitHandler(_req, res) {
  res.status(429).json({
    error: {
      message: 'Too many requests. Please slow down and try again shortly.',
      code: 'RATE_LIMITED',
    },
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    (req, res, next) => {
      const origin = req.get('origin');
      if (origin && isAllowedOrigin(origin, req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
      }
      if (req.method === 'OPTIONS') {
        if (origin && !isAllowedOrigin(origin, req)) {
          return res.status(403).json({ error: { message: 'Origin not allowed.', code: 'BAD_ORIGIN' } });
        }
        return res.sendStatus(204);
      }
      return next();
    },
  );

  app.use(
    compression({
      filter: (req, res) => {
        if (req.path.endsWith('/stream')) return false;
        return compression.filter(req, res);
      },
    }),
  );
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(verifyOrigin);
  app.use(requestLogger);

  if (!config.isTest) {
    app.use(
      '/api',
      rateLimit({
        windowMs: 60 * 1000,
        limit: 500,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        handler: rateLimitHandler,
      }),
    );
    app.use(
      '/api/auth',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 120,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        handler: rateLimitHandler,
      }),
    );
  }

  app.get('/api/health', (_req, res) => {
    try {
      getDb().prepare('SELECT 1 AS ok').get();
      res.json({ ok: true, service: 'seatpulse-api', uptimeSeconds: Math.round(process.uptime()) });
    } catch (error) {
      res.status(503).json({ ok: false, error: 'Database unavailable' });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/holds', holdRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'API route not found.', 'NOT_FOUND')));

  const hasClient = fs.existsSync(path.join(config.clientDist, 'index.html'));
  if (config.isProduction && hasClient) {
    app.use(
      express.static(config.clientDist, {
        index: false,
        maxAge: '1h',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        service: 'SeatPulse API',
        status: 'running',
        hint: 'Start the Vite dev server on port 5173, or run a production build.',
      });
    });
    app.use((_req, _res, next) => next(new ApiError(404, 'Page not found.', 'NOT_FOUND')));
  }

  // Central error handler. Never leak stack traces or SQL to clients.
  app.use((error, req, res, _next) => {
    if (error instanceof ApiError) {
      return res.status(error.status).json({
        error: {
          message: error.message,
          code: error.code,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }

    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: { message: 'The request body is not valid JSON.', code: 'INVALID_JSON' },
      });
    }

    if (error?.type === 'entity.too.large') {
      return res.status(413).json({
        error: { message: 'That request is too large.', code: 'PAYLOAD_TOO_LARGE' },
      });
    }

    if (/UNIQUE constraint failed/i.test(String(error?.message))) {
      return res.status(409).json({
        error: { message: 'That action conflicts with an existing record.', code: 'CONFLICT' },
      });
    }

    console.error(`[error] ${req.method} ${req.originalUrl}`, error);
    return res.status(500).json({
      error: {
        message: config.isProduction
          ? 'Something went wrong on our side. Please try again.'
          : `Unexpected error: ${error?.message || error}`,
        code: 'INTERNAL_ERROR',
      },
    });
  });

  return app;
}
