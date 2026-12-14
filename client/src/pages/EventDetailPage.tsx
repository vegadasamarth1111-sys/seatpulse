import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  Clock3,
  LockKeyhole,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { EventDetail, Hold, Seat } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import { applySeatUpdates, useEventStream } from '../hooks/useEventStream';
import {
  availabilityLabel,
  cx,
  dateParts,
  formatDate,
  formatTime,
  groupSeatsBySection,
  money,
  relativeFromNow,
} from '../lib/format';
import { Poster } from '../components/Poster';
import { SeatLegend, SeatMap, SectionIcon } from '../components/SeatMap';
import { Countdown, LiveBadge } from '../components/Countdown';
import { PageLoader, Skeleton } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';

type PendingSelection = { section: string; seats: Seat[] };

const pendingKey = (slug: string) => `seatpulse:pending:${slug}`;

export function EventDetailPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<EventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [activeSection, setActiveSection] = useState('');
  const [seats, setSeats] = useState<Seat[]>([]);
  const [seatsLoading, setSeatsLoading] = useState(false);
  const [selectedSeats, setSelectedSeats] = useState<Seat[]>([]);
  const [viewerHold, setViewerHold] = useState<Hold | null>(null);
  const [zoom, setZoom] = useState(22);
  const [holding, setHolding] = useState(false);
  const [holdError, setHoldError] = useState('');
  const [releasing, setReleasing] = useState(false);
  const [restored, setRestored] = useState(false);

  useDocumentTitle(data ? data.event.title : 'Show');

  const seatsRef = useRef<Seat[]>([]);
  const selectedRef = useRef<Seat[]>([]);
  useEffect(() => {
    seatsRef.current = seats;
  }, [seats]);
  useEffect(() => {
    selectedRef.current = selectedSeats;
  }, [selectedSeats]);

  const loadEvent = useCallback(
    async (signal?: AbortSignal) => {
      const response = await api.events.get(slug, signal);
      setData(response);
      setViewerHold(response.viewerHold);
      return response;
    },
    [slug],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setPageError('');
    setSelectedSeats([]);
    loadEvent(controller.signal)
      .then((response) => {
        let pending: PendingSelection | null = null;
        try {
          const raw = sessionStorage.getItem(pendingKey(slug));
          if (raw) pending = JSON.parse(raw) as PendingSelection;
        } catch {
          pending = null;
        }
        if (pending && pending.seats.length > 0 && !response.viewerHold) {
          setSelectedSeats(pending.seats);
          setActiveSection(pending.section);
          setRestored(true);
          sessionStorage.removeItem(pendingKey(slug));
          toast.info('Your seats were restored. Continue when you are ready.', 'Welcome back');
        } else {
          const firstOpen = response.sections.find((section) => section.availableSeats > 0) || response.sections[0];
          setActiveSection(firstOpen?.name || '');
        }
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setPageError(err.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, loadEvent]);

  useEffect(() => {
    if (!data || !activeSection) return;
    const controller = new AbortController();
    setSeatsLoading(true);
    api.events
      .seats(slug, activeSection, controller.signal)
      .then((response) => setSeats(response.seats))
      .catch((err: Error) => {
        if (err.name !== 'AbortError') toast.error(err.message);
      })
      .finally(() => setSeatsLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, activeSection, data?.event.id]);

  useEffect(() => {
    if (!data) return;
    const timer = window.setInterval(() => {
      api.events
        .get(slug)
        .then((response) => {
          setData((current) => (current ? { ...current, sections: response.sections } : response));
          setViewerHold(response.viewerHold);
        })
        .catch(() => undefined);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [slug, data?.event.id]);

  const handleSeatUpdates = useCallback(
    (updates: Array<{ id: number; status: Seat['status'] }>) => {
      const previous = seatsRef.current;
      const previousById = new Map(previous.map((seat) => [seat.id, seat]));

      setSeats((current) => applySeatUpdates(current, updates));
      const conflicts = selectedRef.current.filter((seat) =>
        updates.some((update) => update.id === seat.id && ['held', 'sold', 'blocked'].includes(update.status)),
      );
      if (conflicts.length > 0) {
        setSelectedSeats((current) => current.filter((seat) => !conflicts.some((conflict) => conflict.id === seat.id)));
        toast.error(
          `${conflicts.map((seat) => seat.label).join(', ')} just went on hold or sold. Please pick another.`,
          'Seat taken',
        );
      }

      setData((current) => {
        if (!current) return current;
        const deltas = new Map<string, { available: number; held: number; sold: number }>();
        let eventAvailableDelta = 0;
        for (const update of updates) {
          const oldSeat = previousById.get(update.id);
          if (!oldSeat || oldSeat.status === update.status) continue;
          if (oldSeat.status === 'available') eventAvailableDelta -= 1;
          if (update.status === 'available') eventAvailableDelta += 1;
          const delta = deltas.get(oldSeat.section) || { available: 0, held: 0, sold: 0 };
          if (oldSeat.status === 'available') delta.available -= 1;
          if (oldSeat.status === 'held') delta.held -= 1;
          if (oldSeat.status === 'sold') delta.sold -= 1;
          if (update.status === 'available') delta.available += 1;
          if (update.status === 'held') delta.held += 1;
          if (update.status === 'sold') delta.sold += 1;
          deltas.set(oldSeat.section, delta);
        }
        return {
          ...current,
          sections: current.sections.map((section) => {
            const delta = deltas.get(section.name);
            if (!delta) return section;
            return {
              ...section,
              availableSeats: Math.max(0, section.availableSeats + delta.available),
              heldSeats: Math.max(0, section.heldSeats + delta.held),
              soldSeats: Math.max(0, section.soldSeats + delta.sold),
            };
          }),
          event: {
            ...current.event,
            availableSeats: Math.max(0, current.event.availableSeats + eventAvailableDelta),
          },
        };
      });
    },
    [toast],
  );

  const streamState = useEventStream(slug, handleSeatUpdates);

  const selectedIds = useMemo(() => new Set(selectedSeats.map((seat) => seat.id)), [selectedSeats]);
  const ownHeldSeatIds = useMemo(
    () => new Set((viewerHold?.seats || []).map((seat) => seat.id)),
    [viewerHold],
  );

  const subtotal = selectedSeats.reduce((sum, seat) => sum + seat.priceCents, 0);
  const fee = Math.round(subtotal * 0.05);
  const total = subtotal + fee;

  const toggleSeat = (seat: Seat) => {
    setHoldError('');
    setRestored(false);
    if (selectedIds.has(seat.id)) {
      setSelectedSeats((current) => current.filter((item) => item.id !== seat.id));
      return;
    }
    if (selectedSeats.length >= 8) {
      toast.info('Eight seats is the limit for one booking.', 'Hold limit reached');
      return;
    }
    setSelectedSeats((current) => [...current, seat]);
  };

  const refreshSeats = async () => {
    if (!activeSection) return;
    try {
      const response = await api.events.seats(slug, activeSection);
      setSeats(response.seats);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleContinue = async () => {
    if (!data) return;
    setHoldError('');
    if (selectedSeats.length === 0) {
      toast.info('Pick at least one seat from the map.');
      return;
    }
    if (new Date(data.event.startsAt).getTime() < Date.now()) {
      toast.error('This show has already happened.');
      return;
    }
    if (!user) {
      try {
        sessionStorage.setItem(
          pendingKey(slug),
          JSON.stringify({ section: activeSection, seats: selectedSeats } satisfies PendingSelection),
        );
      } catch {
        // Session storage can be unavailable in private modes; the auth redirect still works.
      }
      toast.info('Sign in and your selected seats will be waiting.', 'Almost there');
      navigate(`/login?next=${encodeURIComponent(`/events/${slug}`)}`);
      return;
    }

    setHolding(true);
    try {
      const response = await api.holds.create(data.event.id, selectedSeats.map((seat) => seat.id));
      toast.success('Your seats are held. Complete payment before the timer runs out.', 'Seats reserved');
      navigate(`/checkout/${response.hold.token}`);
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.status === 401) {
        navigate(`/login?next=${encodeURIComponent(`/events/${slug}`)}`);
        return;
      }
      setHoldError(apiError.message);
      toast.error(apiError.message, 'Could not hold those seats');
      const conflicts = (apiError.details as { seats?: Array<{ id: number }> } | undefined)?.seats ?? [];
      if (conflicts.length > 0) {
        const ids = new Set(conflicts.map((seat) => seat.id));
        setSelectedSeats((current) => current.filter((seat) => !ids.has(seat.id)));
      }
      await refreshSeats();
      void loadEvent().catch(() => undefined);
    } finally {
      setHolding(false);
    }
  };

  const handleRelease = async () => {
    if (!viewerHold) return;
    setReleasing(true);
    try {
      await api.holds.release(viewerHold.token);
      const released = viewerHold.seats.map((seat) => ({ id: seat.id, status: 'available' as const }));
      setSeats((current) => applySeatUpdates(current, released));
      setViewerHold(null);
      toast.success('Your hold was released. Those seats are back on sale.');
      void refreshSeats();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setReleasing(false);
    }
  };

  const selectSection = (name: string) => {
    setActiveSection(name);
  };

  if (loading) {
    return (
      <div className="container page-pad">
        <PageLoader label="Opening the box office" />
      </div>
    );
  }

  if (pageError || !data) {
    return (
      <div className="container page-pad">
        <EmptyState
          icon={<AlertCircle size={26} />}
          title="That show is not on sale"
          description={pageError || 'This event could not be found. It may have been removed or not yet published.'}
          actionLabel="Browse all shows"
          actionTo="/events"
        />
      </div>
    );
  }

  const { event, sections } = data;
  const isPast = new Date(event.startsAt).getTime() < Date.now();
  const availability = availabilityLabel(event.availableSeats, event.totalSeats);
  const sectionData = sections.find((section) => section.name === activeSection);
  const soldOut = !isPast && event.availableSeats === 0;
  const selectedGroups = groupSeatsBySection(selectedSeats);

  return (
    <div className="event-detail">
      <div className="container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/events">
            <ChevronLeft size={15} /> All shows
          </Link>
          <span>/</span>
          <span>{event.title}</span>
        </nav>
      </div>

      <section className="event-hero container">
        <div className="event-hero-copy">
          <div className="event-tags">
            <span className="category-chip solid">{event.category}</span>
            <span className={cx('availability-chip', `tone-${availability.tone}`)}>{availability.label}</span>
            {isPast && <span className="status-badge status-cancelled">Show ended</span>}
          </div>
          <p className="eyebrow">{relativeFromNow(event.startsAt)}</p>
          <h1>{event.title}</h1>
          <p className="event-artist">{event.artist}</p>

          <div className="event-facts">
            <div>
              <CalendarDays size={18} />
              <span>
                <strong>{formatDate(event.startsAt)}</strong>
                <small>
                  Doors {event.doorsAt ? formatTime(event.doorsAt) : formatTime(event.startsAt)} · Show {formatTime(event.startsAt)}
                </small>
              </span>
            </div>
            <div>
              <MapPin size={18} />
              <span>
                <strong>{event.venue}</strong>
                <small>{event.city}</small>
              </span>
            </div>
            <div>
              <Users size={18} />
              <span>
                <strong>{event.totalSeats.toLocaleString('en-IN')} seats</strong>
                <small>{event.availableSeats.toLocaleString('en-IN')} currently open</small>
              </span>
            </div>
          </div>

          <p className="event-description">{event.description}</p>

          <div className="trust-row">
            <span>
              <ShieldCheck size={15} /> Single-owner guarantee
            </span>
            <span>
              <Clock3 size={15} /> 5-minute hold
            </span>
            <span>
              <LockKeyhole size={15} /> Secure sandbox checkout
            </span>
          </div>
        </div>

        <div className="event-hero-poster">
          <Poster src={event.imageUrl} title={event.title} artist={event.artist} eager />
          <div className="poster-info-bar">
            <div>
              <small>Starting at</small>
              <strong>{money(event.priceFromCents)}</strong>
            </div>
            <div className="poster-date">
              <span>{dateParts(event.startsAt).day}</span>
              <small>{dateParts(event.startsAt).month}</small>
            </div>
          </div>
        </div>
      </section>

      <section className="container seat-workspace" id="seats">
        <div className="seat-panel">
          <div className="seat-panel-head">
            <div>
              <p className="eyebrow">Live seat map</p>
              <h2>Choose your seats</h2>
            </div>
            <div className="seat-panel-tools">
              <LiveBadge state={streamState} />
              <button type="button" className="icon-button" onClick={refreshSeats} aria-label="Refresh seat availability">
                <RefreshCw size={16} />
              </button>
            </div>
          </div>

          {viewerHold && (
            <div className="hold-banner">
              <span className="hold-banner-icon">
                <Timer size={20} />
              </span>
              <div className="hold-banner-body">
                <strong>
                  {viewerHold.seats.length} seat{viewerHold.seats.length === 1 ? '' : 's'} on hold for you
                </strong>
                <span>
                  {viewerHold.seats.map((seat) => seat.label).join(' · ')} · expires in{' '}
                  <Countdown
                    expiresAt={viewerHold.expiresAt}
                    serverNow={viewerHold.serverNow}
                    onExpire={() => {
                      setViewerHold(null);
                      toast.info('Your hold expired and the seats were released.', 'Hold expired');
                      void refreshSeats();
                    }}
                  />
                </span>
              </div>
              <div className="hold-banner-actions">
                <Link to={`/checkout/${viewerHold.token}`} className="btn btn-primary btn-sm">
                  Resume checkout <ArrowRight size={15} />
                </Link>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleRelease} disabled={releasing}>
                  {releasing ? 'Releasing…' : 'Release'}
                </button>
              </div>
            </div>
          )}

          <div className="section-tabs" role="tablist" aria-label="Seating sections">
            {sections.map((section) => {
              const sectionAvailability = availabilityLabel(section.availableSeats, section.totalSeats);
              return (
                <button
                  key={section.name}
                  type="button"
                  role="tab"
                  aria-selected={activeSection === section.name}
                  className={cx('section-tab', activeSection === section.name && 'active')}
                  onClick={() => selectSection(section.name)}
                >
                  <span className="section-icon">
                    <SectionIcon category={section.category} size={17} />
                  </span>
                  <span className="section-tab-copy">
                    <strong>{section.name}</strong>
                    <small>
                      {money(section.priceCents)} · {section.availableSeats} open
                    </small>
                  </span>
                  <span className={`section-dot tone-${sectionAvailability.tone}`} />
                </button>
              );
            })}
          </div>

          <div className="seat-toolbar">
            <SeatLegend />
            <div className="zoom-control">
              <span>Zoom</span>
              <button type="button" className="icon-button small" onClick={() => setZoom((z) => Math.max(16, z - 2))} aria-label="Zoom out">
                <Minus size={14} />
              </button>
              <input
                type="range"
                min={16}
                max={30}
                step={2}
                value={zoom}
                onChange={(event) => setZoom(Number(event.target.value))}
                aria-label="Seat map zoom"
              />
              <button type="button" className="icon-button small" onClick={() => setZoom((z) => Math.min(30, z + 2))} aria-label="Zoom in">
                <Plus size={14} />
              </button>
            </div>
          </div>

          {seatsLoading ? (
            <div className="seat-map-skeleton" aria-hidden="true">
              {Array.from({ length: 7 }).map((_, index) => (
                <div className="sk-seat-row" key={index}>
                  {Array.from({ length: 18 }).map((__, seatIndex) => (
                    <Skeleton key={seatIndex} className="sk-seat" />
                  ))}
                </div>
              ))}
            </div>
          ) : isPast ? (
            <div className="seat-map-ended">
              <Sparkles size={22} />
              <strong>This show has ended</strong>
              <span>The seat map is preserved for your ticket history.</span>
            </div>
          ) : seats.length === 0 ? (
            <div className="seat-map-ended">
              <AlertCircle size={22} />
              <strong>No seats in this section</strong>
              <span>Try another section from the list above.</span>
            </div>
          ) : (
            <SeatMap
              seats={seats}
              selected={selectedIds}
              ownHeldSeatIds={ownHeldSeatIds}
              onToggle={toggleSeat}
              size={zoom}
            />
          )}

          <div className="seat-footnote">
            <span>
              <Sparkles size={14} /> Prices are per seat and include the section tier.
            </span>
            <span>Up to 8 seats per booking.</span>
          </div>
        </div>

        <aside className="order-panel">
          <div className="order-panel-head">
            <div>
              <p className="eyebrow">Your selection</p>
              <h3>
                {selectedSeats.length === 0
                  ? 'No seats yet'
                  : `${selectedSeats.length} seat${selectedSeats.length === 1 ? '' : 's'} selected`}
              </h3>
            </div>
            {selectedSeats.length > 0 && (
              <button type="button" className="text-button muted" onClick={() => setSelectedSeats([])}>
                Clear
              </button>
            )}
          </div>

          {restored && selectedSeats.length > 0 && (
            <div className="restored-note">
              <RotateCcw size={15} /> Restored from before you signed in.
            </div>
          )}

          {selectedSeats.length === 0 ? (
            <div className="selection-empty">
              <div className="mini-map" aria-hidden="true">
                {Array.from({ length: 24 }).map((_, index) => (
                  <i key={index} className={index === 8 || index === 9 || index === 14 ? 'on' : ''} />
                ))}
              </div>
              <p>Tap any open seat in the map to start your booking.</p>
            </div>
          ) : (
            <div className="selected-groups">
              {selectedGroups.map((group) => (
                <div className="selected-group" key={group.section}>
                  <span>{group.section}</span>
                  <div className="seat-chips">
                    {selectedSeats
                      .filter((seat) => seat.section === group.section)
                      .map((seat) => (
                        <button
                          key={seat.id}
                          type="button"
                          className="seat-chip"
                          onClick={() => toggleSeat(seat)}
                          title={`Remove ${seat.label}`}
                          aria-label={`Remove seat ${seat.label}`}
                        >
                          {seat.label}
                          <Trash2 size={12} />
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="price-breakdown">
            <div>
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>
            <div>
              <span>Convenience fee · 5%</span>
              <strong>{money(fee)}</strong>
            </div>
            <div className="price-total">
              <span>Total</span>
              <strong>{money(total)}</strong>
            </div>
          </div>

          {holdError && (
            <div className="form-error inline">
              <AlertCircle size={15} /> {holdError}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={handleContinue}
            disabled={holding || selectedSeats.length === 0 || isPast || soldOut}
          >
            {holding ? (
              'Holding your seats…'
            ) : isPast ? (
              'Show ended'
            ) : soldOut ? (
              'Sold out'
            ) : user ? (
              <>
                Hold seats & continue <ArrowRight size={17} />
              </>
            ) : (
              <>
                Sign in to hold seats <ArrowRight size={17} />
              </>
            )}
          </button>
          <p className="order-hint">
            <LockKeyhole size={13} /> Seats are reserved only after you continue. Hold expires in 5 minutes.
          </p>

          {sectionData && (
            <div className="section-summary">
              <span>
                <SectionIcon category={sectionData.category} size={15} /> {sectionData.name}
              </span>
              <span>
                {sectionData.availableSeats} of {sectionData.totalSeats} open
              </span>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}
