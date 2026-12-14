import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarRange,
  CheckCircle2,
  CircleSlash2,
  Layers,
  Plus,
  Save,
  Sparkles,
  Ticket,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { api } from '../lib/api';
import type { EventInput, EventSummary, EventSectionInput, SeatSection } from '../types';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import {
  formatDate,
  formatTime,
  localInputToIso,
  money,
  toDateTimeLocal,
} from '../lib/format';
import { Poster } from '../components/Poster';
import { StatusBadge } from '../components/Badges';
import { PageLoader } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';

const CATEGORIES = ['Pop', 'Rock', 'Electronic', 'Hip-Hop', 'Acoustic', 'Festival', 'Arena', 'Classical', 'Comedy'];

const POSTER_PRESETS = [
  { label: 'Aurora', path: '/posters/aurora-nights.svg' },
  { label: 'Midnight', path: '/posters/midnight-circuit.svg' },
  { label: 'Echoes', path: '/posters/echoes-unplugged.svg' },
  { label: 'Skyline', path: '/posters/skyline-fest.svg' },
  { label: 'Crimson', path: '/posters/crimson-reverie.svg' },
  { label: 'Monolith', path: '/posters/monolith.svg' },
  { label: 'Harbor', path: '/posters/neon-harbor.svg' },
  { label: 'Afterhours', path: '/posters/afterhours.svg' },
];

interface SectionDraft {
  id: string;
  name: string;
  category: 'vip' | 'premium' | 'standard' | 'balcony';
  rows: string;
  seatsPerRow: string;
  priceRupees: string;
}

function defaultStart(days = 30, hour = 19, minute = 30) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, minute, 0, 0);
  return toDateTimeLocal(date.toISOString());
}

function makeSection(overrides?: Partial<SectionDraft>): SectionDraft {
  return {
    id: Math.random().toString(36).slice(2, 10),
    name: 'Floor',
    category: 'premium',
    rows: '10',
    seatsPerRow: '16',
    priceRupees: '3500',
    ...overrides,
  };
}

const initialSections: SectionDraft[] = [
  makeSection({ id: 'sec-floor', name: 'Floor', category: 'premium', rows: '10', seatsPerRow: '16', priceRupees: '4500' }),
  makeSection({ id: 'sec-bowl', name: 'Lower Bowl', category: 'standard', rows: '12', seatsPerRow: '18', priceRupees: '2800' }),
  makeSection({ id: 'sec-balcony', name: 'Balcony', category: 'balcony', rows: '8', seatsPerRow: '20', priceRupees: '1500' }),
];

export function AdminEventFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  useDocumentTitle(isEdit ? 'Edit event' : 'New event');
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [existingSections, setExistingSections] = useState<SeatSection[]>([]);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const [form, setForm] = useState({
    title: '',
    artist: '',
    venue: '',
    city: '',
    category: 'Pop',
    description: '',
    startsAt: defaultStart(),
    doorsAt: defaultStart(30, 18, 30),
    imageUrl: '/posters/aurora-nights.svg',
    status: 'draft' as 'draft' | 'published',
  });
  const [sections, setSections] = useState<SectionDraft[]>(initialSections);

  useEffect(() => {
    if (!isEdit) return;
    let active = true;
    setLoading(true);
    api.admin
      .event(Number(id))
      .then((response) => {
        if (!active) return;
        setEvent(response.event);
        setExistingSections(response.sections);
        setForm({
          title: response.event.title,
          artist: response.event.artist,
          venue: response.event.venue,
          city: response.event.city,
          category: response.event.category,
          description: response.event.description,
          startsAt: toDateTimeLocal(response.event.startsAt),
          doorsAt: response.event.doorsAt ? toDateTimeLocal(response.event.doorsAt) : '',
          imageUrl: response.event.imageUrl || '',
          status: response.event.status === 'draft' ? 'draft' : 'published',
        });
      })
      .catch((err: Error) => setLoadError(err.message))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isEdit]);

  const sectionTotals = useMemo(() => {
    let totalSeats = 0;
    let revenue = 0;
    for (const section of sections) {
      const rows = Number(section.rows) || 0;
      const perRow = Number(section.seatsPerRow) || 0;
      const price = Number(section.priceRupees) || 0;
      totalSeats += rows * perRow;
      revenue += rows * perRow * price;
    }
    return { totalSeats, revenue };
  }, [sections]);

  const updateField = (field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setServerError('');
  };

  const updateSection = (sectionId: string, field: keyof SectionDraft, value: string) => {
    setSections((current) =>
      current.map((section) => (section.id === sectionId ? { ...section, [field]: value } : section)),
    );
    setServerError('');
  };

  const addSection = () => {
    setSections((current) => [
      ...current,
      makeSection({
        id: Math.random().toString(36).slice(2, 10),
        name: `Section ${current.length + 1}`,
        category: 'standard',
        priceRupees: '2000',
      }),
    ]);
  };

  const removeSection = (sectionId: string) => {
    if (sections.length === 1) {
      toast.info('An event needs at least one seating section.');
      return;
    }
    setSections((current) => current.filter((section) => section.id !== sectionId));
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (form.title.trim().length < 2) nextErrors.title = 'Give the show a title.';
    if (form.artist.trim().length < 2) nextErrors.artist = 'Add the artist or lineup.';
    if (form.venue.trim().length < 2) nextErrors.venue = 'Add the venue.';
    if (form.city.trim().length < 2) nextErrors.city = 'Add the city.';
    if (!form.startsAt) nextErrors.startsAt = 'Choose a start date and time.';
    else if (new Date(form.startsAt).getTime() <= Date.now()) nextErrors.startsAt = 'The show must start in the future.';
    if (form.doorsAt && new Date(form.doorsAt).getTime() >= new Date(form.startsAt).getTime()) {
      nextErrors.doorsAt = 'Doors should open before the show starts.';
    }
    if (!isEdit) {
      if (sections.some((section) => !section.name.trim())) nextErrors.sections = 'Every section needs a name.';
      if (sections.some((section) => Number(section.rows) < 1 || Number(section.seatsPerRow) < 1)) {
        nextErrors.sections = 'Rows and seats per row must be at least 1.';
      }
      if (sections.some((section) => Number(section.priceRupees) < 50)) {
        nextErrors.sections = 'Every seat must cost at least ₹50.';
      }
      if (sectionTotals.totalSeats > 50000) nextErrors.sections = 'The layout exceeds the 50,000 seat limit.';
      const names = sections.map((section) => section.name.trim().toLowerCase());
      if (new Set(names).size !== names.length) nextErrors.sections = 'Section names must be unique.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (eventSubmit: FormEvent) => {
    eventSubmit.preventDefault();
    setServerError('');
    if (!validate()) {
      toast.error('Check the highlighted fields before saving.');
      return;
    }

    const payload = {
      title: form.title.trim(),
      artist: form.artist.trim(),
      venue: form.venue.trim(),
      city: form.city.trim(),
      category: form.category,
      description: form.description.trim(),
      startsAt: localInputToIso(form.startsAt),
      doorsAt: form.doorsAt ? localInputToIso(form.doorsAt) : null,
      imageUrl: form.imageUrl.trim() || null,
      status: form.status,
    };

    setSaving(true);
    try {
      if (isEdit) {
        const response = await api.admin.updateEvent(Number(id), payload);
        setEvent(response.event);
        toast.success('Event updated.');
      } else {
        const sectionPayload: EventSectionInput[] = sections.map((section) => ({
          name: section.name.trim(),
          category: section.category,
          rows: Number(section.rows),
          seatsPerRow: Number(section.seatsPerRow),
          priceCents: Math.round(Number(section.priceRupees) * 100),
        }));
        const response = await api.admin.createEvent({ ...payload, sections: sectionPayload } as EventInput);
        toast.success(
          `"${response.event.title}" created with ${sectionTotals.totalSeats.toLocaleString('en-IN')} seats.`,
        );
        navigate('/admin/events');
      }
    } catch (err) {
      const message = (err as Error).message;
      setServerError(message);
      toast.error(message, 'Could not save event');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEvent = async () => {
    if (!event) return;
    setCancelling(true);
    try {
      const response = await api.admin.updateEvent(event.id, { status: 'cancelled' });
      setEvent(response.event);
      setForm((current) => ({ ...current, status: 'published' }));
      setCancelOpen(false);
      const cancellation = response.cancellation;
      toast.success(
        cancellation
          ? `Event cancelled. ${cancellation.releasedHolds} holds released and ${cancellation.refundedBookings} bookings refunded.`
          : 'Event cancelled.',
      );
      setExistingSections(response.sections);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="page-pad">
        <PageLoader label="Loading the show" />
      </div>
    );
  }

  if (loadError) {
    return (
      <EmptyState
        icon={<AlertCircle size={26} />}
        title="Could not open that event"
        description={loadError}
        actionLabel="Back to events"
        actionTo="/admin/events"
      />
    );
  }

  const cancelled = event?.status === 'cancelled';
  const displayTitle = form.title || event?.title || 'Your next show';
  const displayArtist = form.artist || event?.artist || 'Artist name';

  return (
    <div className="studio-page">
      <header className="studio-page-head">
        <div>
          <Link to="/admin/events" className="text-link small">
            <ArrowLeft size={15} /> All events
          </Link>
          <h1>{isEdit ? 'Edit show.' : 'Build a new show.'}</h1>
          <p>
            {isEdit
              ? 'Update the details or manage the lifecycle. Seat layouts are locked once created.'
              : 'Set the details, design the seating bowl, and decide when it goes on sale.'}
          </p>
        </div>
        {event && (
          <div className="studio-actions">
            <StatusBadge status={event.status} />
            {event.status === 'published' && (
              <Link to={`/events/${event.slug}`} className="btn btn-ghost btn-sm" target="_blank">
                View live page
              </Link>
            )}
          </div>
        )}
      </header>

      {cancelled && (
        <div className="cancelled-banner">
          <CircleSlash2 size={22} />
          <div>
            <strong>This event is cancelled.</strong>
            <span>Holds were released and confirmed bookings were refunded. The event is read-only now.</span>
          </div>
        </div>
      )}

      <form className="event-form" onSubmit={handleSubmit}>
        <div className="event-form-main">
          <div className="panel">
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Step 1</p>
                <h3>Show details</h3>
              </div>
              <Sparkles size={18} />
            </div>

            {serverError && (
              <div className="form-error">
                <AlertCircle size={16} /> {serverError}
              </div>
            )}

            <div className="field-grid">
              <div className="field">
                <label htmlFor="event-title">Show title</label>
                <input
                  id="event-title"
                  value={form.title}
                  onChange={(ev) => updateField('title', ev.target.value)}
                  placeholder="Aurora Nights"
                  disabled={cancelled}
                  className={errors.title ? 'invalid' : ''}
                />
                {errors.title && <span className="field-error">{errors.title}</span>}
              </div>
              <div className="field">
                <label htmlFor="event-artist">Artist / lineup</label>
                <input
                  id="event-artist"
                  value={form.artist}
                  onChange={(ev) => updateField('artist', ev.target.value)}
                  placeholder="Aurora Vale"
                  disabled={cancelled}
                  className={errors.artist ? 'invalid' : ''}
                />
                {errors.artist && <span className="field-error">{errors.artist}</span>}
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="event-venue">Venue</label>
                <input
                  id="event-venue"
                  value={form.venue}
                  onChange={(ev) => updateField('venue', ev.target.value)}
                  placeholder="Jio World Garden"
                  disabled={cancelled}
                  className={errors.venue ? 'invalid' : ''}
                />
                {errors.venue && <span className="field-error">{errors.venue}</span>}
              </div>
              <div className="field">
                <label htmlFor="event-city">City</label>
                <input
                  id="event-city"
                  value={form.city}
                  onChange={(ev) => updateField('city', ev.target.value)}
                  placeholder="Mumbai"
                  disabled={cancelled}
                  className={errors.city ? 'invalid' : ''}
                />
                {errors.city && <span className="field-error">{errors.city}</span>}
              </div>
            </div>

            <div className="field-grid three">
              <div className="field">
                <label htmlFor="event-category">Genre</label>
                <select
                  id="event-category"
                  value={form.category}
                  onChange={(ev) => updateField('category', ev.target.value)}
                  disabled={cancelled}
                >
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="event-start">Show starts</label>
                <input
                  id="event-start"
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(ev) => updateField('startsAt', ev.target.value)}
                  disabled={cancelled}
                  className={errors.startsAt ? 'invalid' : ''}
                />
                {errors.startsAt && <span className="field-error">{errors.startsAt}</span>}
              </div>
              <div className="field">
                <label htmlFor="event-doors">Doors open</label>
                <input
                  id="event-doors"
                  type="datetime-local"
                  value={form.doorsAt}
                  onChange={(ev) => updateField('doorsAt', ev.target.value)}
                  disabled={cancelled}
                  className={errors.doorsAt ? 'invalid' : ''}
                />
                {errors.doorsAt && <span className="field-error">{errors.doorsAt}</span>}
              </div>
            </div>

            <div className="field">
              <label htmlFor="event-description">Description</label>
              <textarea
                id="event-description"
                rows={4}
                value={form.description}
                onChange={(ev) => updateField('description', ev.target.value)}
                placeholder="Tell ticket buyers what makes this night special."
                maxLength={4000}
                disabled={cancelled}
              />
              <span className="field-hint">{form.description.length}/4000</span>
            </div>

            <div className="field">
              <label>Poster</label>
              <div className="poster-picker">
                {POSTER_PRESETS.map((preset) => (
                  <button
                    key={preset.path}
                    type="button"
                    className={`poster-swatch ${form.imageUrl === preset.path ? 'active' : ''}`}
                    onClick={() => updateField('imageUrl', preset.path)}
                    disabled={cancelled}
                    title={preset.label}
                  >
                    <Poster src={preset.path} title={preset.label} artist={preset.label} />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
              <label className="field-sub-label" htmlFor="event-image">
                Or use an image URL
              </label>
              <input
                id="event-image"
                value={form.imageUrl}
                onChange={(ev) => updateField('imageUrl', ev.target.value)}
                placeholder="https://example.com/poster.jpg or /posters/aurora-nights.svg"
                disabled={cancelled}
              />
            </div>
          </div>

          <div className="panel">
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Step 2</p>
                <h3>Seating plan</h3>
              </div>
              <Layers size={18} />
            </div>

            {isEdit ? (
              <>
                <p className="muted-text">
                  This layout is locked because seats are already attached to holds and bookings. To change it, create a
                  new event.
                </p>
                <div className="section-readonly">
                  {existingSections.map((section) => (
                    <div className="section-readonly-row" key={section.name}>
                      <div>
                        <strong>{section.name}</strong>
                        <span>
                          {section.category} · {section.rows} rows × {section.seatsPerRow} seats ·{' '}
                          {money(section.priceCents)}
                        </span>
                      </div>
                      <div>
                        <strong>{section.totalSeats.toLocaleString('en-IN')}</strong>
                        <span>{section.availableSeats} open</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="plan-totals">
                  <div>
                    <span>Total seats</span>
                    <strong>{event?.totalSeats.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span>Seats sold</span>
                    <strong>{event?.soldSeats.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span>Revenue</span>
                    <strong>{money(event?.revenueCents || 0)}</strong>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="section-editor">
                  <div className="section-editor-head">
                    <span>Section</span>
                    <span>Tier</span>
                    <span>Rows</span>
                    <span>Seats / row</span>
                    <span>Price (₹)</span>
                    <span />
                  </div>
                  {sections.map((section) => (
                    <div className="section-editor-row" key={section.id}>
                      <input
                        value={section.name}
                        onChange={(ev) => updateSection(section.id, 'name', ev.target.value)}
                        aria-label="Section name"
                        disabled={cancelled}
                      />
                      <select
                        value={section.category}
                        onChange={(ev) => updateSection(section.id, 'category', ev.target.value)}
                        aria-label="Section tier"
                        disabled={cancelled}
                      >
                        <option value="vip">VIP</option>
                        <option value="premium">Premium</option>
                        <option value="standard">Standard</option>
                        <option value="balcony">Balcony</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={section.rows}
                        onChange={(ev) => updateSection(section.id, 'rows', ev.target.value)}
                        aria-label="Rows"
                        disabled={cancelled}
                      />
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={section.seatsPerRow}
                        onChange={(ev) => updateSection(section.id, 'seatsPerRow', ev.target.value)}
                        aria-label="Seats per row"
                        disabled={cancelled}
                      />
                      <input
                        type="number"
                        min={50}
                        value={section.priceRupees}
                        onChange={(ev) => updateSection(section.id, 'priceRupees', ev.target.value)}
                        aria-label="Price in rupees"
                        disabled={cancelled}
                      />
                      <button
                        type="button"
                        className="icon-button small danger"
                        onClick={() => removeSection(section.id)}
                        aria-label={`Remove ${section.name}`}
                        disabled={cancelled}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <button type="button" className="btn btn-ghost btn-sm add-section" onClick={addSection} disabled={cancelled}>
                  <Plus size={15} /> Add section
                </button>
                {errors.sections && <span className="field-error">{errors.sections}</span>}

                <div className="plan-totals">
                  <div>
                    <span>Total seats</span>
                    <strong>{sectionTotals.totalSeats.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span>Potential revenue</span>
                    <strong>{money(sectionTotals.revenue * 100)}</strong>
                  </div>
                  <div>
                    <span>Capacity limit</span>
                    <strong>50,000</strong>
                  </div>
                </div>
                <p className="field-hint">
                  <TriangleAlert size={13} /> Seats are generated automatically with row labels A, B, C… and numbers
                  starting at 1. Maximum 50,000 seats per event.
                </p>
              </>
            )}
          </div>
        </div>

        <aside className="event-form-side">
          <div className="panel preview-panel">
            <p className="eyebrow">Preview</p>
            <div className="preview-poster">
              <Poster src={form.imageUrl || null} title={displayTitle} artist={displayArtist} />
            </div>
            <div className="preview-copy">
              <span className="category-chip">{form.category}</span>
              <h3>{displayTitle}</h3>
              <p>{displayArtist}</p>
              <small>
                {form.startsAt
                  ? `${formatDate(localInputToIso(form.startsAt))} · ${formatTime(localInputToIso(form.startsAt))}`
                  : 'Set a date'}{' '}
                · {form.city || 'City'}
              </small>
            </div>
          </div>

          <div className="panel publish-panel">
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Step 3</p>
                <h3>Publish</h3>
              </div>
              <CheckCircle2 size={18} />
            </div>

            {cancelled ? (
              <p className="muted-text">This event has been cancelled and can no longer be edited or published.</p>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="event-status">Visibility</label>
                  <select
                    id="event-status"
                    value={form.status}
                    onChange={(ev) => updateField('status', ev.target.value)}
                    disabled={event?.status === 'published'}
                  >
                    <option value="draft">Draft — only the team can see it</option>
                    <option value="published">Published — on sale now</option>
                  </select>
                  {event?.status === 'published' && (
                    <span className="field-hint">A live event stays published. Cancel it below to take it off sale.</span>
                  )}
                </div>
                <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
                  <Save size={16} />{' '}
                  {saving ? 'Saving…' : isEdit ? 'Save changes' : form.status === 'published' ? 'Create & publish' : 'Create draft'}
                </button>
                <p className="publish-note">
                  <Ticket size={14} />{' '}
                  {isEdit
                    ? 'Changes appear instantly on the live seat map.'
                    : `${sectionTotals.totalSeats.toLocaleString('en-IN')} seats will be generated for this show.`}
                </p>
              </>
            )}
          </div>

          {isEdit && event && event.status !== 'cancelled' && (
            <div className="panel danger-panel">
              <div className="panel-head compact">
                <div>
                  <p className="eyebrow">Danger zone</p>
                  <h3>Cancel this event</h3>
                </div>
                <TriangleAlert size={18} />
              </div>
              <p>
                Cancelling releases every active hold and refunds all {event.soldSeats > 0 ? 'confirmed bookings' : 'bookings'}.
                Seats become unavailable permanently.
              </p>
              <button type="button" className="btn btn-danger-ghost btn-block btn-sm" onClick={() => setCancelOpen(true)}>
                <CircleSlash2 size={15} /> Cancel event & refund
              </button>
            </div>
          )}

          {isEdit && event && (
            <div className="panel detail-note">
              <CalendarRange size={16} />
              <div>
                <strong>{event.totalSeats.toLocaleString('en-IN')} seats</strong>
                <span>
                  Created {formatDate(event.createdAt)} · {event.soldSeats} sold · {event.heldSeats} held
                </span>
              </div>
            </div>
          )}
        </aside>
      </form>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this event?"
        description="Every live hold will be released and every confirmed booking refunded. Seats will be blocked permanently. This cannot be undone."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCancelOpen(false)}>
              Keep it on sale
            </button>
            <button type="button" className="btn btn-danger" onClick={handleCancelEvent} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel event'}
            </button>
          </>
        }
      >
        <div className="modal-warning">
          <TriangleAlert size={16} />
          <span>
            {event?.soldSeats || 0} seats are sold and {event?.heldSeats || 0} are currently held. All of them will be
            released or refunded.
          </span>
        </div>
      </Modal>
    </div>
  );
}
