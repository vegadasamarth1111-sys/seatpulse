import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Copy,
  MapPin,
  Printer,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Booking } from '../types';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import {
  formatDate,
  formatDateTime,
  formatTime,
  groupSeatsBySection,
  money,
} from '../lib/format';
import { brandLabel } from '../lib/payment';
import { downloadCalendarInvite } from '../lib/calendar';
import { PageLoader } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/Badges';
import { Modal } from '../components/Modal';

export function BookingPage() {
  const { reference = '' } = useParams();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [copied, setCopied] = useState(false);

  useDocumentTitle(booking ? `${booking.event.title} ticket` : 'Your ticket');
  const isNew = searchParams.get('new') === '1';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.bookings.get(reference);
      setBooking(response.booking);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [reference]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyReference = async () => {
    if (!booking) return;
    try {
      await navigator.clipboard.writeText(booking.reference);
      setCopied(true);
      toast.success('Booking reference copied.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy automatically. Select the reference manually.');
    }
  };

  const handleCancel = async () => {
    if (!booking) return;
    setCancelling(true);
    try {
      const response = await api.bookings.cancel(booking.reference);
      setBooking(response.booking);
      setCancelOpen(false);
      toast.success('Booking cancelled and seats released. A refund was issued to the sandbox card.');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="container page-pad">
        <PageLoader label="Loading your ticket" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="container page-pad">
        <EmptyState
          icon={<AlertCircle size={26} />}
          title="We could not find that ticket"
          description={error || 'It may belong to another account, or the reference is incorrect.'}
          actionLabel="Back to my tickets"
          actionTo="/account/bookings"
        />
      </div>
    );
  }

  const groups = groupSeatsBySection(booking.seats);
  const cancelled = booking.status !== 'confirmed';
  const displayTime = booking.event.doorsAt ? formatTime(booking.event.doorsAt) : formatTime(booking.event.startsAt);

  return (
    <div className="container booking-page">
      <div className="booking-top">
        <Link to="/account/bookings" className="text-link">
          <ArrowLeft size={16} /> My tickets
        </Link>
        <StatusBadge status={booking.status} />
      </div>

      {isNew && !cancelled && (
        <div className="success-banner">
          <span className="success-check">
            <CheckCircle2 size={26} />
          </span>
          <div>
            <p className="eyebrow">Payment approved</p>
            <h1>You&apos;re going.</h1>
            <p>
              Your seats are locked in. A confirmation for <strong>{booking.reference}</strong> is ready below — add it
              to your calendar or print it for the door.
            </p>
          </div>
        </div>
      )}

      {cancelled && (
        <div className="cancelled-banner">
          <XCircle size={22} />
          <div>
            <strong>This booking is {booking.status}.</strong>
            <span>
              The seats were returned to the pool and the sandbox payment was refunded. You can book again any time.
            </span>
          </div>
          <Link to={`/events/${booking.event.slug}`} className="btn btn-ghost btn-sm">
            Find seats again
          </Link>
        </div>
      )}

      <div className="ticket-layout">
        <div className={`ticket ${cancelled ? 'ticket-cancelled' : ''}`}>
          <div className="ticket-main">
            <div className="ticket-head">
              <span className="ticket-kicker">SeatPulse presents</span>
              <span className="ticket-ref">#{booking.reference}</span>
            </div>
            <h2>{booking.event.title}</h2>
            <p className="ticket-artist">{booking.event.artist}</p>

            <div className="ticket-info-grid">
              <div>
                <span>Date</span>
                <strong>{formatDate(booking.event.startsAt)}</strong>
                <small>Doors {displayTime}</small>
              </div>
              <div>
                <span>Venue</span>
                <strong>{booking.event.venue}</strong>
                <small>{booking.event.city}</small>
              </div>
              <div>
                <span>Seats</span>
                <strong>{booking.seats.length} reserved</strong>
                <small>{booking.seatLabels.join(' · ') || 'General admission'}</small>
              </div>
              <div>
                <span>Entry</span>
                <strong>Gate opens 60 min early</strong>
                <small>Bring a valid ID</small>
              </div>
            </div>

            <div className="ticket-seat-groups">
              {groups.map((group) => (
                <div key={group.section}>
                  <span>{group.section}</span>
                  <div>
                    {group.labels.map((label) => (
                      <em key={label}>{label}</em>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {cancelled && <span className="cancelled-stamp">CANCELLED</span>}
          </div>

          <div className="ticket-stub">
            <span className="stub-admit">ADMIT ONE</span>
            {booking.qrDataUrl ? (
              <img src={booking.qrDataUrl} alt={`QR code for booking ${booking.reference}`} />
            ) : (
              <div className="qr-placeholder">
                <Ticket size={30} />
              </div>
            )}
            <span className="stub-code">{booking.checkInCode || booking.reference}</span>
            <span className="stub-note">Scan at the gate</span>
          </div>
          <span className="ticket-notch notch-left" aria-hidden="true" />
          <span className="ticket-notch notch-right" aria-hidden="true" />
        </div>

        <div className="ticket-actions">
          <div className="panel">
            <p className="eyebrow">Your ticket</p>
            <h3>Keep it close.</h3>
            <p className="muted-text">
              Your QR code is unique to this booking. Screenshot it, print it, or add the show to your calendar.
            </p>
            <div className="ticket-action-buttons">
              <button type="button" className="btn btn-primary" onClick={() => downloadCalendarInvite(booking)}>
                <CalendarPlus size={16} /> Add to calendar
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
                <Printer size={16} /> Print ticket
              </button>
              <button type="button" className="btn btn-ghost" onClick={copyReference}>
                <Copy size={16} /> {copied ? 'Copied!' : 'Copy reference'}
              </button>
            </div>
            <div className="ticket-security">
              <ShieldCheck size={18} />
              <div>
                <strong>Valid for one entry</strong>
                <span>Booking {booking.reference} · {formatDateTime(booking.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className="panel order-detail-panel">
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Order summary</p>
                <h3>Payment details</h3>
              </div>
              <MapPin size={17} />
            </div>
            <div className="summary-seats">
              <div className="summary-seat-row">
                <span>Seats</span>
                <strong>{booking.seatLabels.join(', ')}</strong>
              </div>
              <div className="summary-seat-row">
                <span>Subtotal</span>
                <strong>{money(booking.subtotalCents)}</strong>
              </div>
              <div className="summary-seat-row">
                <span>Convenience fee</span>
                <strong>{money(booking.feeCents)}</strong>
              </div>
              <div className="summary-seat-row total">
                <span>Total paid</span>
                <strong>{money(booking.totalCents)}</strong>
              </div>
              <div className="summary-seat-row">
                <span>Paid with</span>
                <strong>
                  {brandLabel(booking.paymentBrand)}
                  {booking.cardLast4 ? ` ···· ${booking.cardLast4}` : ' · QR'}
                </strong>
              </div>
              <div className="summary-seat-row">
                <span>Booked</span>
                <strong>{formatDateTime(booking.createdAt)}</strong>
              </div>
            </div>

            {booking.status === 'confirmed' &&
              (booking.canCancel ? (
                <button type="button" className="btn btn-danger-ghost btn-block btn-sm" onClick={() => setCancelOpen(true)}>
                  Cancel booking
                </button>
              ) : (
                <p className="cancel-note">
                  Self-service cancellation closed 24 hours before the show. Contact the box office for help.
                </p>
              ))}
          </div>
        </div>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this booking?"
        description="Your seats will return to the pool immediately and the sandbox payment will be refunded. This cannot be undone."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCancelOpen(false)}>
              Keep my tickets
            </button>
            <button type="button" className="btn btn-danger" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel booking'}
            </button>
          </>
        }
      >
        <div className="modal-seat-list">
          {booking.seatLabels.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      </Modal>
    </div>
  );
}
