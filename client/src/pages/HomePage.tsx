import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Clock3,
  CreditCard,
  LockKeyhole,
  MapPin,
  MousePointerClick,
  Radio,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import type { EventsResponse } from '../types';
import { compactNumber, formatDate, formatTime, money } from '../lib/format';
import { useDocumentTitle } from '../hooks/useCountdown';
import { EventCard } from '../components/EventCard';
import { EventCardSkeleton } from '../components/Loaders';
import { Poster } from '../components/Poster';
import { EmptyState } from '../components/EmptyState';
import { AlertCircle } from 'lucide-react';

const steps = [
  {
    number: '01',
    icon: MousePointerClick,
    title: 'Pick your seats',
    body: 'Explore the live seat map. See exactly what is open, what just went on hold, and what is gone — no refresh required.',
  },
  {
    number: '02',
    icon: Clock3,
    title: 'Hold them for 5 minutes',
    body: 'Your selection is reserved the moment you continue. A visible countdown keeps you honest; the seats return automatically if time runs out.',
  },
  {
    number: '03',
    icon: Ticket,
    title: 'Pay and walk in',
    body: 'One secure checkout, one instant ticket. Every seat is sold exactly once, guarded by an atomic database claim.',
  },
];

const guarantees = [
  {
    icon: ShieldCheck,
    title: 'Never sold twice',
    body: 'A seat can only move from available to held to sold through a guarded transaction. Two buyers, one winner — always.',
    tag: 'Atomic claims',
  },
  {
    icon: Clock3,
    title: 'Holds expire on their own',
    body: 'Abandoned checkouts release their seats within seconds of the deadline. No support ticket required.',
    tag: 'Auto-release',
  },
  {
    icon: Radio,
    title: 'Live availability',
    body: 'Every hold, release and sale streams to open seat maps in real time, so you never click a seat that is already gone.',
    tag: 'Server-sent events',
  },
  {
    icon: CreditCard,
    title: 'A checkout you can trust',
    body: 'Card checks, clear totals and a sandbox payment flow. No card number is ever stored — just the last four digits.',
    tag: 'Sandbox payments',
  },
];

export function HomePage() {
  useDocumentTitle('Live shows, reserved');
  const [data, setData] = useState<EventsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.events
      .list({ limit: 12, category }, controller.signal)
      .then((response) => setData(response))
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [category, reloadKey]);

  const events = data?.events ?? [];
  const featured = [...events].sort((a, b) => b.totalSeats - a.totalSeats)[0];
  const heroEvent = featured || {
    title: 'Monolith: World Tour',
    artist: 'KAIJU',
    city: 'Ahmedabad',
    venue: 'Narendra Modi Stadium',
    imageUrl: '/posters/monolith.svg',
    startsAt: new Date(Date.now() + 60 * 86400000).toISOString(),
    totalSeats: 50000,
    priceFromCents: 300000,
  };
  const megaEvent = events.find((event) => event.totalSeats >= 10000);
  const artists = events.length > 0 ? events.map((event) => event.artist) : ['Aurora Vale', 'Neon Pulse', 'KAIJU', 'Aria Sen'];

  return (
    <div className="home">
      <section className="hero container">
        <div className="hero-copy">
          <span className="eyebrow hero-eyebrow">
            <span className="live-dot" /> Season 2026/27 · Now booking
          </span>
          <h1>
            Great nights start with the <span className="text-gradient">right seat.</span>
          </h1>
          <p className="hero-sub">
            Fifty thousand seats. Five minutes to decide. One clean checkout. SeatPulse holds your selection while you
            pay — and never sells it to anyone else.
          </p>
          <div className="button-row hero-actions">
            <a className="btn btn-primary btn-lg" href="#shows">
              Browse shows <ArrowRight size={18} />
            </a>
            <a className="btn btn-ghost btn-lg" href="#how-it-works">
              How holds work
            </a>
          </div>
          <div className="hero-stats">
            <div>
              <strong>{compactNumber(heroEvent.totalSeats)}+</strong>
              <span>seats under management</span>
            </div>
            <div>
              <strong>5 min</strong>
              <span>to complete payment</span>
            </div>
            <div>
              <strong>100%</strong>
              <span>single-owner guarantee</span>
            </div>
          </div>
        </div>

        <div className="hero-art" aria-label="Featured show">
          <div className="hero-poster-card">
            <Poster
              src={heroEvent.imageUrl}
              title={heroEvent.title}
              artist={heroEvent.artist}
              eager
            />
            <div className="hero-poster-info">
              <span className="category-chip">{formatDate(heroEvent.startsAt)}</span>
              <h3>{heroEvent.title}</h3>
              <p>
                <MapPin size={14} /> {heroEvent.venue}, {heroEvent.city}
              </p>
              <div className="hero-poster-foot">
                <span>
                  from <strong>{money(heroEvent.priceFromCents ?? 300000)}</strong>
                </span>
                <Link to={`/events/${(featured as { slug?: string } | undefined)?.slug || 'monolith-world-tour'}`} className="round-arrow">
                  <ArrowRight size={18} />
                </Link>
              </div>
            </div>
          </div>

          <div className="float-card float-ticket">
            <div className="float-card-head">
              <span className="pulse-icon">
                <Sparkles size={14} />
              </span>
              <div>
                <strong>3 seats held</strong>
                <span>Floor A · Row 12</span>
              </div>
              <span className="float-timer">04:58</span>
            </div>
            <div className="mini-seat-grid" aria-hidden="true">
              {Array.from({ length: 18 }).map((_, index) => (
                <i
                  key={index}
                  className={
                    index === 4 || index === 5 || index === 10
                      ? 'ms-selected'
                      : index === 8 || index === 14
                        ? 'ms-held'
                        : index === 2 || index === 16
                          ? 'ms-sold'
                          : ''
                  }
                />
              ))}
            </div>
            <div className="float-card-foot">
              <span>Protected by an atomic hold</span>
              <BadgeCheck size={15} />
            </div>
          </div>

          <div className="float-card float-live">
            <span className="live-dot" />
            <div>
              <strong>Live availability</strong>
              <span>Synced just now</span>
            </div>
          </div>
          <span className="hero-orbit orbit-one" aria-hidden="true" />
          <span className="hero-orbit orbit-two" aria-hidden="true" />
        </div>
      </section>

      <section className="marquee" aria-label="Artists on SeatPulse">
        <div className="marquee-track">
          {[...artists, ...artists, ...artists].map((artist, index) => (
            <span key={`${artist}-${index}`}>
              {artist} <i>✦</i>
            </span>
          ))}
        </div>
      </section>

      <section className="section container" id="shows">
        <div className="section-head">
          <div>
            <p className="eyebrow">On sale now</p>
            <h2>Find your next night out.</h2>
            <p className="section-sub">Small rooms, big stages, and one 50,000-seat stadium. All in one place.</p>
          </div>
          <Link to="/events" className="text-link">
            View all shows <ArrowRight size={16} />
          </Link>
        </div>

        <div className="filter-chips" role="group" aria-label="Filter shows by category">
          <button type="button" className={`chip ${category === '' ? 'active' : ''}`} onClick={() => setCategory('')}>
            <Sparkles size={14} /> All shows
          </button>
          {(data?.filters.categories ?? []).map((item) => (
            <button
              key={item}
              type="button"
              className={`chip ${category === item ? 'active' : ''}`}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="event-grid">
            {Array.from({ length: 6 }).map((_, index) => (
              <EventCardSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={<AlertCircle size={26} />}
            title="The box office is having a moment"
            description={error}
          >
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadKey((value) => value + 1)}>
              Try again
            </button>
          </EmptyState>
        ) : events.length === 0 ? (
          <EmptyState
            icon={<Ticket size={26} />}
            title="No shows in this category yet"
            description="Try another genre, or take a look at everything that is on sale."
          >
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCategory('')}>
              Show everything
            </button>
          </EmptyState>
        ) : (
          <div className="event-grid">
            {events.slice(0, 6).map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
      </section>

      {megaEvent && (
        <section className="section container">
          <div className="mega-banner">
            <div className="mega-poster">
              <Poster src={megaEvent.imageUrl} title={megaEvent.title} artist={megaEvent.artist} />
            </div>
            <div className="mega-copy">
              <span className="eyebrow">
                <Radio size={13} /> The big one
              </span>
              <h2>
                Fifty thousand seats.
                <br />
                <span className="text-gradient">One impossible view.</span>
              </h2>
              <p>
                {megaEvent.title} at {megaEvent.venue}. Built to prove the booking engine at scale — every seat mapped,
                held and sold without a single duplicate.
              </p>
              <div className="mega-stats">
                <div>
                  <strong>{megaEvent.totalSeats.toLocaleString('en-IN')}</strong>
                  <span>seats</span>
                </div>
                <div>
                  <strong>{megaEvent.availableSeats.toLocaleString('en-IN')}</strong>
                  <span>still open</span>
                </div>
                <div>
                  <strong>{formatTime(megaEvent.startsAt)}</strong>
                  <span>{formatDate(megaEvent.startsAt)}</span>
                </div>
              </div>
              <Link to={`/events/${megaEvent.slug}`} className="btn btn-primary">
                Explore the seat map <ArrowRight size={17} />
              </Link>
            </div>
            <span className="mega-ring" aria-hidden="true" />
            <span className="mega-ring mega-ring-two" aria-hidden="true" />
          </div>
        </section>
      )}

      <section className="section container" id="how-it-works">
        <div className="section-head centered">
          <div>
            <p className="eyebrow">Three steps, five minutes</p>
            <h2>Good seats. Zero drama.</h2>
            <p className="section-sub">
              A booking flow designed around the only question that matters: is this seat actually mine?
            </p>
          </div>
        </div>
        <div className="steps-grid">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <article className="step-card" key={step.number}>
                <span className="step-number">{step.number}</span>
                <span className="step-icon">
                  <Icon size={22} />
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section container" id="guarantees">
        <div className="guarantee-band">
          <div className="guarantee-intro">
            <p className="eyebrow">Engineered for the rush</p>
            <h2>When 500,000 people arrive at once.</h2>
            <p>
              The hard part is not the seat map. It is making sure the same seat never belongs to two people — even
              when everyone clicks at the same millisecond.
            </p>
            <div className="guarantee-badges">
              <span>
                <LockKeyhole size={14} /> Row-level locking
              </span>
              <span>
                <Users size={14} /> Role-based access
              </span>
            </div>
          </div>
          <div className="guarantee-grid">
            {guarantees.map((item) => {
              const Icon = item.icon;
              return (
                <article className="guarantee-card" key={item.title}>
                  <span className="guarantee-icon">
                    <Icon size={20} />
                  </span>
                  <span className="guarantee-tag">{item.tag}</span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section container">
        <div className="cta-band">
          <div className="cta-posters" aria-hidden="true">
            <Poster src="/posters/aurora-nights.svg" title="Aurora Nights" artist="Aurora Vale" />
            <Poster src="/posters/monolith.svg" title="Monolith" artist="KAIJU" />
            <Poster src="/posters/echoes-unplugged.svg" title="Echoes Unplugged" artist="Aria Sen" />
          </div>
          <div className="cta-copy">
            <p className="eyebrow">Your seat is waiting</p>
            <h2>Make a night of it.</h2>
            <p>Every great show begins with a small decision. Pick the seat, and we will handle the rest.</p>
            <div className="button-row">
              <Link to="/events" className="btn btn-primary btn-lg">
                Find a show <ArrowRight size={18} />
              </Link>
              <Link to="/signup" className="btn btn-ghost btn-lg">
                Create an account
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
