import express from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../validation.js';
import {
  activeHoldsForAdmin,
  createEvent,
  deleteEvent,
  getAdminEvent,
  listAdminEvents,
  listUsers,
  statsFor,
  updateEvent,
  updateUserRole,
} from '../services/admin.js';
import { listAllBookings } from '../services/bookings.js';
import { pagination } from '../utils.js';

const router = express.Router();

router.use(authenticate, requireRole('organizer', 'admin'));

const sectionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Give every section a name.')
    .max(40, 'Section names are limited to 40 characters.'),
  category: z.enum(['vip', 'premium', 'standard', 'balcony']),
  rows: z.coerce.number().int().min(1, 'A section needs at least one row.').max(120, 'Maximum 120 rows per section.'),
  seatsPerRow: z.coerce
    .number()
    .int()
    .min(1, 'A row needs at least one seat.')
    .max(120, 'Maximum 120 seats per row.'),
  priceCents: z.coerce
    .number()
    .int()
    .min(5000, 'Minimum ticket price is ₹50.')
    .max(10_000_000, 'Maximum ticket price is ₹1,00,000.'),
});

const eventFields = {
  title: z.string().trim().min(2, 'Enter a show title.').max(120),
  artist: z.string().trim().min(2, 'Enter the artist or lineup.').max(120),
  venue: z.string().trim().min(2, 'Enter the venue.').max(160),
  city: z.string().trim().min(2, 'Enter the city.').max(80),
  category: z.string().trim().min(2).max(40),
  description: z.string().trim().max(4000).optional().default(''),
  startsAt: z
    .string()
    .min(10, 'Choose a start date.')
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid start date.'),
  doorsAt: z
    .string()
    .optional()
    .nullable()
    .refine((value) => !value || !Number.isNaN(Date.parse(value)), 'Enter a valid doors time.'),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .refine(
      (value) => !value || value.startsWith('/') || /^https?:\/\//i.test(value),
      'Use an https:// image URL or an uploaded poster path.',
    ),
  status: z.enum(['draft', 'published']).optional().default('draft'),
};

const createEventSchema = z
  .object({
    ...eventFields,
    sections: z.array(sectionSchema).min(1, 'Add at least one seating section.').max(30, 'Maximum 30 sections.'),
  })
  .superRefine((value, ctx) => {
    const total = value.sections.reduce((sum, section) => sum + section.rows * section.seatsPerRow, 0);
    if (total > 50_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'This layout exceeds the 50,000 seat limit.',
        path: ['sections'],
      });
    }
    const names = value.sections.map((section) => section.name.toLowerCase());
    if (new Set(names).size !== names.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Section names must be unique.',
        path: ['sections'],
      });
    }
  });

const updateEventSchema = z
  .object({
    ...eventFields,
    status: z.enum(['draft', 'published', 'cancelled']).optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update.');

const pageQuery = z.object({
  q: z.string().trim().max(80).optional().default(''),
  status: z.string().trim().max(20).optional().default(''),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

router.get('/stats', (req, res) => {
  res.json(statsFor(req.user));
});

router.get('/events', validate(pageQuery, 'query'), (req, res) => {
  res.json(
    listAdminEvents(req.user, {
      q: req.query.q,
      status: req.query.status,
      page: req.query.page,
      limit: req.query.limit,
    }),
  );
});

router.post('/events', validate(createEventSchema), (req, res) => {
  const result = createEvent(req.user, req.body);
  res.status(201).json(result);
});

router.get('/events/:id', (req, res) => {
  res.json(getAdminEvent(req.user, Number(req.params.id)));
});

router.patch('/events/:id', validate(updateEventSchema), (req, res) => {
  res.json(updateEvent(req.user, Number(req.params.id), req.body));
});

router.delete('/events/:id', (req, res) => {
  res.json(deleteEvent(req.user, Number(req.params.id)));
});

router.get('/bookings', validate(pageQuery, 'query'), (req, res) => {
  const eventId = req.query.eventId || '';
  const result = listAllBookings({
    q: req.query.q,
    status: req.query.status,
    eventId,
    organizerId: req.user.role === 'organizer' ? req.user.id : null,
    page: req.query.page,
    limit: req.query.limit,
  });
  res.json(result);
});

router.get('/holds', (req, res) => {
  res.json({ holds: activeHoldsForAdmin(req.user) });
});

router.get('/users', requireRole('admin'), validate(pageQuery, 'query'), (req, res) => {
  const role = ['user', 'organizer', 'admin'].includes(req.query.role) ? req.query.role : '';
  res.json(
    listUsers({
      q: req.query.q,
      role,
      page: req.query.page,
      limit: req.query.limit,
    }),
  );
});

router.patch(
  '/users/:id',
  requireRole('admin'),
  validate(
    z
      .object({
        role: z.enum(['user', 'organizer', 'admin']).optional(),
        isActive: z.boolean().optional(),
      })
      .refine((value) => value.role !== undefined || value.isActive !== undefined, 'Nothing to update.'),
  ),
  (req, res) => {
    res.json(updateUserRole(req.user, Number(req.params.id), req.body));
  },
);

export default router;
