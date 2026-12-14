import express from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { config } from '../config.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../validation.js';
import { asyncHandler } from '../utils.js';
import {
  cancelBooking,
  getBookingForViewer,
  listBookingsForUser,
  purchaseHold,
} from '../services/bookings.js';
import { ApiError } from '../utils.js';

const router = express.Router();

const purchaseSchema = z
  .object({
    holdToken: z.string().min(10).max(120),
    method: z.enum(['card', 'upi']).optional().default('card'),
    card: z
      .object({
        number: z.string().min(12).max(25),
        name: z.string().trim().min(2).max(80),
        expiry: z.string().min(4).max(7),
        cvc: z.string().min(3).max(4),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.method === 'card' && !value.card) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['card'],
        message: 'Enter your card details to pay.',
      });
    }
  });

const mineSchema = z.object({
  status: z.enum(['upcoming', 'past', 'confirmed', 'cancelled', '']).optional().default(''),
});

router.use(authenticate);

router.post(
  '/',
  validate(purchaseSchema),
  asyncHandler(async (req, res) => {
    // A short pause makes the sandbox payment feel like a real gateway call.
    await new Promise((resolve) => setTimeout(resolve, config.isTest ? 0 : 550));
    const result = purchaseHold({
      userId: req.user.id,
      holdToken: req.body.holdToken,
      method: req.body.method,
      card: req.body.card,
    });
    res.status(result.alreadyPaid ? 200 : 201).json(result);
  }),
);

router.get('/', validate(mineSchema, 'query'), (req, res) => {
  res.json({ bookings: listBookingsForUser(req.user.id, { status: req.query.status }) });
});

router.get(
  '/:reference',
  asyncHandler(async (req, res) => {
    const result = getBookingForViewer(req.params.reference, req.user);
    if (!result || result.forbidden) {
      throw new ApiError(404, 'Booking not found.', 'BOOKING_NOT_FOUND');
    }

    let qrDataUrl = null;
    try {
      qrDataUrl = await QRCode.toDataURL(
        `SEATPULSE|${result.booking.reference}|${result.booking.event.id}`,
        {
          width: 260,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0b0b12', light: '#ffffff' },
        },
      );
    } catch {
      qrDataUrl = null;
    }

    res.json({
      booking: {
        ...result.booking,
        qrDataUrl,
        checkInCode: result.booking.reference,
      },
    });
  }),
);

router.post('/:reference/cancel', (req, res) => {
  const booking = cancelBooking({ reference: req.params.reference, viewer: req.user });
  res.json({ booking });
});

export default router;
