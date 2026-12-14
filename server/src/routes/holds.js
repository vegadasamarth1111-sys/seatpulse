import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../validation.js';
import { asyncHandler } from '../utils.js';
import {
  createHold,
  getActiveHoldForUser,
  getHoldForUser,
  releaseHoldByToken,
} from '../services/holds.js';
import { buildUpiPayment } from '../services/upi.js';

const router = express.Router();

const createSchema = z.object({
  eventId: z.coerce.number().int().positive('Choose an event.'),
  seatIds: z
    .array(z.coerce.number().int().positive())
    .min(1, 'Select at least one seat.')
    .max(config.maxSeatsPerHold, `You can hold up to ${config.maxSeatsPerHold} seats.`),
});

router.use(authenticate);

router.post('/', validate(createSchema), (req, res) => {
  const hold = createHold({
    userId: req.user.id,
    eventId: req.body.eventId,
    seatIds: req.body.seatIds,
  });
  res.status(201).json({ hold });
});

router.get('/active', (req, res) => {
  res.json({ hold: getActiveHoldForUser(req.user.id) });
});

router.get(
  '/:token/upi',
  asyncHandler(async (req, res) => {
    const payment = await buildUpiPayment({ token: req.params.token, userId: req.user.id });
    res.json({ payment });
  }),
);

router.get('/:token', (req, res) => {
  res.json({ hold: getHoldForUser(req.params.token, req.user.id) });
});

router.delete('/:token', (req, res) => {
  res.json(releaseHoldByToken({ token: req.params.token, userId: req.user.id }));
});

export default router;
