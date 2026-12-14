import express from 'express';
import { z } from 'zod';
import { optionalAuth } from '../middleware/auth.js';
import { getDb } from '../db.js';
import { getEventBySlug, getSeatsForSection, listPublicEvents } from '../services/events.js';
import { subscribe } from '../services/live.js';
import { ApiError, nowIso, pagination } from '../utils.js';
import { validate } from '../validation.js';

const router = express.Router();

const listSchema = z.object({
  q: z.string().trim().max(80).optional().default(''),
  city: z.string().trim().max(80).optional().default(''),
  category: z.string().trim().max(40).optional().default(''),
  sort: z.enum(['soonest', 'price', 'newest']).optional().default('soonest'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(48).optional().default(12),
});

router.get('/', validate(listSchema, 'query'), (req, res) => {
  const { q, city, category, sort, page, limit } = req.query;
  res.json(listPublicEvents({ q, city, category, sort, page, limit }));
});

router.get('/:slug', optionalAuth, (req, res, next) => {
  const data = getEventBySlug(req.params.slug, req.user?.id ?? null);
  if (!data) return next(new ApiError(404, 'That show could not be found.', 'EVENT_NOT_FOUND'));
  return res.json(data);
});

router.get('/:slug/seats', validate(z.object({ section: z.string().trim().min(1).max(80) }), 'query'), (req, res, next) => {
  const event = getEventBySlug(req.params.slug);
  if (!event) return next(new ApiError(404, 'That show could not be found.', 'EVENT_NOT_FOUND'));

  const data = getSeatsForSection(event.event.id, req.query.section);
  if (!data) return next(new ApiError(404, 'That seating section could not be found.', 'SECTION_NOT_FOUND'));
  return res.json(data);
});

/**
 * Server-Sent Events stream. The client subscribes to one show and receives
 * a small `seats` message whenever a seat is held, released, sold, or expires.
 */
router.get('/:slug/stream', (req, res, next) => {
  const event = getEventBySlug(req.params.slug);
  if (!event) return next(new ApiError(404, 'That show could not be found.', 'EVENT_NOT_FOUND'));

  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  res.write(`retry: 3000\nevent: ready\ndata: ${JSON.stringify({ eventId: event.event.id, at: nowIso() })}\n\n`);
  const unsubscribe = subscribe(event.event.id, res);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': ping\n\n');
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });

  return undefined;
});

export default router;
