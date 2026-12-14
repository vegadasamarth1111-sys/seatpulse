import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Copy,
  CreditCard,
  Info,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Smartphone,
  Timer,
} from 'lucide-react';
import { api, type PaymentCard } from '../lib/api';
import type { Hold, UpiPayment } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCountdown, useDocumentTitle } from '../hooks/useCountdown';
import {
  formatCountdown,
  formatDate,
  formatTime,
  groupSeatsBySection,
  money,
} from '../lib/format';
import {
  brandLabel,
  detectBrand,
  formatCardNumber,
  formatExpiry,
  validateCardForm,
} from '../lib/payment';
import { Poster } from '../components/Poster';
import { PageLoader } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { Spinner } from '../components/Loaders';

const emptyCard: PaymentCard = { number: '', name: '', expiry: '', cvc: '' };

function futureExpiry(): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 2);
  return formatExpiry(
    `${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getFullYear()).slice(-2)}`,
  );
}

export function CheckoutPage() {
  useDocumentTitle('Checkout');
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [hold, setHold] = useState<Hold | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [form, setForm] = useState<PaymentCard>(emptyCard);
  const [method, setMethod] = useState<'card' | 'upi'>('card');
  const [upi, setUpi] = useState<UpiPayment | null>(null);
  const [upiLoading, setUpiLoading] = useState(false);
  const [upiError, setUpiError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [expired, setExpired] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releasing, setReleasing] = useState(false);

  const loadHold = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const response = await api.holds.get(token);
        setHold(response.hold);
        if (response.hold.status !== 'active') setExpired(true);
        if (response.hold.status === 'completed' && response.hold.booking) {
          navigate(`/booking/${response.hold.booking.reference}`, { replace: true });
        }
      } catch (error) {
        setPageError((error as Error).message);
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [token, navigate],
  );

  useEffect(() => {
    void loadHold();
  }, [loadHold]);

  const remaining = useCountdown(hold?.expiresAt, hold?.serverNow);
  const totalSeconds = useMemo(() => {
    if (!hold) return 300;
    return Math.max(1, (new Date(hold.expiresAt).getTime() - new Date(hold.createdAt).getTime()) / 1000);
  }, [hold]);
  const progress = Math.max(0, Math.min(100, (remaining / totalSeconds) * 100));

  useEffect(() => {
    if (hold && hold.status === 'active' && remaining === 0) {
      setExpired(true);
      void loadHold(true);
    }
  }, [remaining, hold, loadHold]);

  useEffect(() => {
    if (method !== 'upi' || !hold) return;
    let active = true;
    setUpiLoading(true);
    setUpiError('');
    api.holds
      .upi(hold.token)
      .then((response) => {
        if (active) setUpi(response.payment);
      })
      .catch((error: Error) => {
        if (active) setUpiError(error.message);
      })
      .finally(() => {
        if (active) setUpiLoading(false);
      });
    return () => {
      active = false;
    };
  }, [method, hold]);

  const copyUpiId = async () => {
    if (!upi) return;
    try {
      await navigator.clipboard.writeText(upi.upiId);
      toast.success('UPI ID copied.');
    } catch {
      toast.error('Could not copy the UPI ID.');
    }
  };

  const brand = detectBrand(form.number);

  const updateField = (field: keyof PaymentCard, value: string) => {
    let next = value;
    if (field === 'number') next = formatCardNumber(value);
    if (field === 'expiry') next = formatExpiry(value);
    if (field === 'cvc') next = value.replace(/\D/g, '').slice(0, 4);
    if (field === 'name') next = value.slice(0, 80);
    setForm((current) => ({ ...current, [field]: next }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setServerError('');
  };

  const useTestCard = (decline = false) => {
    setForm({
      number: decline ? '4000 0000 0000 0002' : '4242 4242 4242 4242',
      name: user?.name || 'Sam Kapoor',
      expiry: futureExpiry(),
      cvc: '123',
    });
    setErrors({});
    setServerError('');
    toast.info(decline ? 'Decline test card filled. Submit to see the error path.' : 'Test card filled. Submit when ready.');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (processing || !hold) return;
    setServerError('');
    if (method === 'card') {
      const validation = validateCardForm(form);
      setErrors(validation);
      if (Object.keys(validation).length > 0) return;
    } else if (!upi) {
      setServerError('The UPI code is still preparing. Give it a second and try again.');
      return;
    }

    setProcessing(true);
    try {
      const response =
        method === 'upi'
          ? await api.bookings.pay(token, { method: 'upi' })
          : await api.bookings.pay(token, { method: 'card', card: form });
      toast.success(
        method === 'upi' ? 'UPI payment confirmed. Your seats are yours.' : 'Payment approved. Your seats are officially yours.',
        'Booking confirmed',
      );
      navigate(`/booking/${response.booking.reference}?new=1`, { replace: true });
    } catch (error) {
      const message = (error as Error).message;
      setServerError(message);
      toast.error(message, 'Payment could not be completed');
      if ((error as { code?: string }).code === 'HOLD_EXPIRED') {
        setExpired(true);
        void loadHold(true);
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleRelease = async () => {
    if (!hold) return;
    setReleasing(true);
    try {
      await api.holds.release(hold.token);
      toast.success('Seats released. They are back on sale.');
      navigate(`/events/${hold.event.slug}`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setReleasing(false);
      setReleaseOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="container page-pad">
        <PageLoader label="Preparing your checkout" />
      </div>
    );
  }

  if (pageError || !hold) {
    return (
      <div className="container page-pad">
        <EmptyState
          icon={<AlertCircle size={26} />}
          title="This hold could not be found"
          description={pageError || 'The hold may have expired, or it belongs to another account.'}
          actionLabel="Browse shows"
          actionTo="/events"
        />
      </div>
    );
  }

  if (expired || hold.status !== 'active') {
    return (
      <div className="container checkout-page">
        <div className="expired-card">
          <span className="expired-icon">
            <Clock3 size={30} />
          </span>
          <p className="eyebrow">Hold expired</p>
          <h1>Your seats went back on sale.</h1>
          <p>
            The five-minute payment window closed, so we released your seats to keep the inventory fair. Nothing was
            charged. Pick a new set and we will hold them again.
          </p>
          <div className="expired-seats">
            {hold.seats.map((seat) => (
              <span key={seat.id}>{seat.label}</span>
            ))}
          </div>
          <div className="button-row">
            <Link to={`/events/${hold.event.slug}`} className="btn btn-primary">
              Choose seats again <ArrowRight size={17} />
            </Link>
            <Link to="/events" className="btn btn-ghost">
              Browse shows
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const groups = groupSeatsBySection(hold.seats);
  const critical = remaining <= 60;

  return (
    <div className="container checkout-page">
      <div className="checkout-top">
        <Link to={`/events/${hold.event.slug}`} className="text-link">
          <ArrowLeft size={16} /> Back to seat map
        </Link>
        <div className="checkout-steps">
          <span className="done">
            <CheckCircle2 size={15} /> Seats
          </span>
          <i />
          <span className="active">
            <span className="step-dot" /> Payment
          </span>
          <i />
          <span>
            <span className="step-dot" /> Ticket
          </span>
        </div>
        <span className="secure-badge">
          <LockKeyhole size={14} /> Secure checkout
        </span>
      </div>

      <div className="checkout-grid">
        <div className="checkout-main">
          <div className="panel payment-panel">
            <div className="panel-head">
              <div>
                <p className="eyebrow">Step 2 of 3</p>
                <h1>Payment details</h1>
              </div>
              <span className="sandbox-tag">
                <Info size={13} /> Sandbox mode
              </span>
            </div>

            <div className="payment-methods" role="tablist" aria-label="Payment method">
              <button
                type="button"
                role="tab"
                aria-selected={method === 'card'}
                className={`payment-method ${method === 'card' ? 'active' : ''}`}
                onClick={() => {
                  setMethod('card');
                  setServerError('');
                }}
              >
                <span className="payment-method-icon">
                  <CreditCard size={20} />
                </span>
                <span>
                  <strong>Card</strong>
                  <small>Visa · Mastercard · RuPay</small>
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={method === 'upi'}
                className={`payment-method ${method === 'upi' ? 'active' : ''}`}
                onClick={() => {
                  setMethod('upi');
                  setServerError('');
                  setErrors({});
                }}
              >
                <span className="payment-method-icon">
                  <QrCode size={20} />
                </span>
                <span>
                  <strong>UPI QR</strong>
                  <small>Scan with any UPI app</small>
                </span>
                <em className="payment-method-badge">Instant</em>
              </button>
            </div>

            {method === 'card' && (
              <>
                <div className="demo-card-row">
                  <div>
                    <strong>Try the demo</strong>
                    <span>No real money moves. Use a test card below.</span>
                  </div>
                  <div className="demo-card-actions">
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => useTestCard(false)}>
                      Use success card
                    </button>
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => useTestCard(true)}>
                      Try a decline
                    </button>
                  </div>
                </div>

                <div className={`card-preview brand-${brand}`}>
                  <div className="card-preview-top">
                    <span className="card-chip" />
                    <span className="card-brand">{brandLabel(brand)}</span>
                  </div>
                  <div className="card-preview-number">
                    {form.number || '4242 4242 4242 4242'}
                  </div>
                  <div className="card-preview-bottom">
                    <div>
                      <span>Cardholder</span>
                      <strong>{form.name || user?.name || 'YOUR NAME'}</strong>
                    </div>
                    <div>
                      <span>Expires</span>
                      <strong>{form.expiry || 'MM/YY'}</strong>
                    </div>
                  </div>
                  <span className="card-glow" aria-hidden="true" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} noValidate>
              {method === 'card' && (
                <>
              <div className="field">
                <label htmlFor="card-name">Name on card</label>
                <input
                  id="card-name"
                  type="text"
                  autoComplete="cc-name"
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  placeholder={user?.name || 'Sam Kapoor'}
                  className={errors.name ? 'invalid' : ''}
                />
                {errors.name && <span className="field-error">{errors.name}</span>}
              </div>

              <div className="field">
                <label htmlFor="card-number">Card number</label>
                <div className={`input-with-icon ${errors.number ? 'invalid' : ''}`}>
                  <CreditCard size={17} />
                  <input
                    id="card-number"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    value={form.number}
                    onChange={(event) => updateField('number', event.target.value)}
                    placeholder="4242 4242 4242 4242"
                    maxLength={23}
                  />
                  <span className="input-brand">{brand !== 'card' ? brandLabel(brand) : ''}</span>
                </div>
                {errors.number && <span className="field-error">{errors.number}</span>}
              </div>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="card-expiry">Expiry</label>
                  <input
                    id="card-expiry"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-exp"
                    value={form.expiry}
                    onChange={(event) => updateField('expiry', event.target.value)}
                    placeholder="MM/YY"
                    maxLength={5}
                    className={errors.expiry ? 'invalid' : ''}
                  />
                  {errors.expiry && <span className="field-error">{errors.expiry}</span>}
                </div>
                <div className="field">
                  <label htmlFor="card-cvc">CVC</label>
                  <input
                    id="card-cvc"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-csc"
                    value={form.cvc}
                    onChange={(event) => updateField('cvc', event.target.value)}
                    placeholder={brand === 'amex' ? '1234' : '123'}
                    maxLength={4}
                    className={errors.cvc ? 'invalid' : ''}
                  />
                  {errors.cvc && <span className="field-error">{errors.cvc}</span>}
                </div>
              </div>
                </>
              )}

              {method === 'upi' && (
                <div className="upi-pane">
                  {upiLoading ? (
                    <div className="upi-loading">
                      <Spinner size={22} />
                      <span>Preparing your UPI QR code…</span>
                    </div>
                  ) : upiError ? (
                    <div className="upi-loading upi-error">
                      <AlertCircle size={22} />
                      <span>{upiError}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          if (!hold) return;
                          setUpi(null);
                          setUpiError('');
                          setUpiLoading(true);
                          api.holds
                            .upi(hold.token)
                            .then((response) => setUpi(response.payment))
                            .catch((error: Error) => setUpiError(error.message))
                            .finally(() => setUpiLoading(false));
                        }}
                      >
                        Try again
                      </button>
                    </div>
                  ) : upi ? (
                    <>
                      <div className="upi-summary">
                        <span className="upi-badge">
                          <Smartphone size={13} /> UPI QR
                        </span>
                        <div>
                          <strong>Scan &amp; pay {money(upi.amountCents)}</strong>
                          <span>Open any UPI app, scan the code, and approve the payment.</span>
                        </div>
                      </div>

                      <div className="upi-card">
                        <div className="upi-payee">
                          <span className="upi-avatar">{upi.payeeName.charAt(0).toUpperCase()}</span>
                          <div>
                            <strong>{upi.payeeName}</strong>
                            <small>UPI ID · {upi.upiId}</small>
                          </div>
                          <button type="button" className="icon-button small" onClick={copyUpiId} aria-label="Copy UPI ID">
                            <Copy size={14} />
                          </button>
                        </div>

                        <div className="upi-qr">
                          <img src={upi.qrDataUrl} alt={`UPI QR code to pay ${money(upi.amountCents)} to ${upi.payeeName}`} />
                        </div>

                        <p className="upi-scan-hint">Scan to pay with any UPI app</p>

                        <div className="upi-total-row">
                          <span>Amount</span>
                          <strong>{money(upi.amountCents)}</strong>
                        </div>
                      </div>

                      <a className="btn btn-ghost btn-block upi-open-link" href={upi.deepLink}>
                        <Smartphone size={16} /> Open in UPI app
                      </a>

                      <p className="upi-demo-note">
                        <Info size={13} /> Sandbox QR — this never contacts a payment gateway. After you scan, tap the
                        confirm button below to issue the ticket.
                      </p>
                    </>
                  ) : null}
                </div>
              )}

              {serverError && (
                <div className="form-error">
                  <AlertCircle size={16} /> {serverError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-block btn-lg"
                disabled={processing || (method === 'upi' && (upiLoading || !upi))}
              >
                {processing ? (
                  <>
                    <Spinner size={17} /> Processing payment…
                  </>
                ) : method === 'upi' ? (
                  <>
                    <QrCode size={17} /> Confirm UPI payment · {money(hold.pricing.totalCents)}
                  </>
                ) : (
                  <>
                    <LockKeyhole size={17} /> Pay {money(hold.pricing.totalCents)}
                  </>
                )}
              </button>
              <p className="payment-terms">
                {method === 'upi'
                  ? 'Demo UPI checkout — the QR encodes this order and amount. No payment gateway is contacted and no real money moves.'
                  : 'Demo checkout — cards are validated and tokenised in the browser, never stored. Only the last four digits and brand are saved with the booking.'}
              </p>
            </form>
          </div>
        </div>

        <aside className="checkout-side">
          <div className={`hold-timer-card ${critical ? 'critical' : ''}`}>
            <div className="hold-timer-head">
              <span>
                <Timer size={18} /> Seats held for you
              </span>
              <strong>{formatCountdown(remaining)}</strong>
            </div>
            <div className="hold-progress" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p>
              {critical
                ? 'Less than a minute left. Complete payment to keep these seats.'
                : 'We will release these seats automatically when the timer ends.'}
            </p>
          </div>

          <div className="panel summary-panel">
            <div className="summary-event">
              <Poster src={hold.event.imageUrl} title={hold.event.title} artist={hold.event.artist} />
              <div>
                <span>{hold.event.artist}</span>
                <h2>{hold.event.title}</h2>
                <p>
                  {formatDate(hold.event.startsAt)} · {formatTime(hold.event.startsAt)}
                </p>
                <p>
                  {hold.event.venue}, {hold.event.city}
                </p>
              </div>
            </div>

            <div className="summary-seats">
              <span className="summary-label">Your seats</span>
              {groups.map((group) => (
                <div key={group.section} className="summary-seat-row">
                  <span>{group.section}</span>
                  <strong>{group.labels.join(', ')}</strong>
                </div>
              ))}
            </div>

            <div className="price-breakdown">
              <div>
                <span>Subtotal · {hold.seats.length} seats</span>
                <strong>{money(hold.pricing.subtotalCents)}</strong>
              </div>
              <div>
                <span>Convenience fee · 5%</span>
                <strong>{money(hold.pricing.feeCents)}</strong>
              </div>
              <div className="price-total">
                <span>Total due</span>
                <strong>{money(hold.pricing.totalCents)}</strong>
              </div>
            </div>

            <div className="summary-security">
              <ShieldCheck size={18} />
              <div>
                <strong>Protected checkout</strong>
                <span>Your seats are locked to you until the timer ends.</span>
              </div>
            </div>

            <button type="button" className="text-button muted release-link" onClick={() => setReleaseOpen(true)}>
              Release seats and go back
            </button>
          </div>
        </aside>
      </div>

      <Modal
        open={releaseOpen}
        onClose={() => setReleaseOpen(false)}
        title="Release these seats?"
        description="They will immediately go back on sale and someone else could book them."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setReleaseOpen(false)}>
              Keep my seats
            </button>
            <button type="button" className="btn btn-danger" onClick={handleRelease} disabled={releasing}>
              {releasing ? 'Releasing…' : 'Yes, release them'}
            </button>
          </>
        }
      />
    </div>
  );
}
