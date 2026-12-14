import QRCode from 'qrcode';
import { config } from '../config.js';
import { ApiError } from '../utils.js';
import { getHoldForUser } from './holds.js';

/**
 * Build a UPI payment intent for an active hold.
 *
 * The sandbox has no PSP callback, so this returns everything the checkout
 * screen needs to render a scannable QR. The amount is always recalculated
 * from the held seats on the server — never trusted from the client.
 */
export async function buildUpiPayment({ token, userId }) {
  const hold = getHoldForUser(token, userId);

  if (hold.status !== 'active') {
    throw new ApiError(410, 'This hold is no longer active. Please pick your seats again.', 'HOLD_EXPIRED');
  }
  if (!config.upi.id || !config.upi.id.includes('@')) {
    throw new ApiError(503, 'UPI checkout is not configured.', 'UPI_UNAVAILABLE');
  }

  const amount = hold.pricing.totalCents;
  const amountText = (amount / 100).toFixed(2);
  const note = `SeatPulse ${hold.event.title}`.slice(0, 48);
  const reference = `SP${hold.token.slice(0, 16)}`.toUpperCase();

  const params = new URLSearchParams({
    pa: config.upi.id,
    pn: config.upi.name,
    am: amountText,
    cu: 'INR',
    tn: note,
    tr: reference,
  });

  const deepLink = `upi://pay?${params.toString()}`;
  const qrDataUrl = await QRCode.toDataURL(deepLink, {
    width: 340,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0b0b12', light: '#ffffff' },
  });

  return {
    gateway: 'sandbox-upi',
    upiId: config.upi.id,
    payeeName: config.upi.name,
    amountCents: amount,
    currency: 'INR',
    note,
    reference,
    deepLink,
    qrDataUrl,
    expiresAt: hold.expiresAt,
  };
}
