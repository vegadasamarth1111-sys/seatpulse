import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Clock3,
  Compass,
  MapPin,
  Ticket,
  TicketX,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Booking } from '../types';
import { useDocumentTitle } from '../hooks/useCountdown';
import { dateParts, formatDate, formatTime, groupSeatsBySection, money } from '../lib/format';
import { Poster } from '../components/Poster';
import { StatusBadge } from '../components/Badges';
import { PageLoader, Skeleton } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';

const tabs = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'All tickets' },
] as const;

type TabKey = (typeof tabs)[number]['key'];

export function MyBookingsPage() {
  useDocumentTitle('My tickets');
  const [params, setParams] = useSearchParams();
  const initialTab = (tabs.find((tab) => tab.key === params.get('tab'))?.key || 'upcoming') as TabKey;
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.bookings
      .mine()
      .then((response) => {
        if (active) setBookings(response.bookings);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const now = Date.now();
  const filtered = useMemo(() => {
    const list = [...bookings];
    if (tab === 'all') return list;
    if (tab === 'cancelled') return list.filter((booking) => booking.status !== 'confirmed');
    if (tab === 'upcoming') {
      return list
        .filter((booking) => booking.status === 'confirmed' && new Date(booking.event.startsAt).getTime() >= now)
        .sort((a, b) => new Date(a.event.startsAt).getTime() - new Date(b.event.startsAt).getTime());
    }
    return list
      .filter((booking) => new Date(booking.event.startsAt).getTime() < now)
      .sort((a, b) => new Date(b.event.startsAt).getTime() - new Date(a.event.startsAt).getTime());
  }, [bookings, tab, now]);

  const counts = useMemo(
    () => ({
      upcoming: bookings.filter(
        (booking) => booking.status === 'confirmed' && new Date(booking.event.startsAt).getTime() >= now,
      ).length,
      past: bookings.filter((booking) => new Date(booking.event.startsAt).getTime() < now).length,
      cancelled: bookings.filter((booking) => booking.status !== 'confirmed').length,
      all: bookings.length,
    }),
    [bookings, now],
  );

  const changeTab = (key: TabKey) => {
    setTab(key);
    setParams(key === 'upcoming' ? {} : { tab: key }, { replace: true });
  };

  return (
    <div className="container account-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <Ticket size={13} /> Your wallet
          </p>
          <h1>My tickets</h1>
          <p>Every seat you own, every night you have planned, and every refund in one place.</p>
        </div>
        <Link to="/events" className="btn btn-primary">
          <Compass size={16} /> Find a show
        </Link>
      </header>

      <div className="ticket-tabs" role="tablist" aria-label="Filter tickets">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`ticket-tab ${tab === item.key ? 'active' : ''}`}
            onClick={() => changeTab(item.key)}
          >
            {item.label}
            <span>{counts[item.key]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="booking-list">
          {Array.from({ length: 3 }).map((_, index) => (
            <div className="booking-row skeleton-booking" key={index}>
              <Skeleton className="sk-poster-sm" />
              <div className="sk-body">
                <Skeleton className="sk-line sk-line-sm" />
                <Skeleton className="sk-line sk-line-md" />
                <Skeleton className="sk-line" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <EmptyState icon={<AlertCircle size={26} />} title="Could not load your tickets" description={error} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={tab === 'cancelled' ? <TicketX size={26} /> : <Ticket size={26} />}
          title={tab === 'upcoming' ? 'No upcoming shows — yet.' : 'Nothing in this tab'}
          description={
            tab === 'upcoming'
              ? 'The best nights start with a seat. Browse what is on sale and find yours.'
              : 'Tickets will appear here as your plans change.'
          }
          actionLabel="Browse shows"
          actionTo="/events"
        />
      ) : (
        <div className="booking-list">
          {filtered.map((booking) => {
            const groups = groupSeatsBySection(booking.seats);
            const date = dateParts(booking.event.startsAt);
            const hasEnded = new Date(booking.event.startsAt).getTime() < now;
            return (
              <article className={`booking-row ${booking.status !== 'confirmed' ? 'is-cancelled' : ''}`} key={booking.id}>
                <Link to={`/booking/${booking.reference}`} className="booking-poster" aria-label={`View ticket for ${booking.event.title}`}>
                  <Poster src={booking.event.imageUrl} title={booking.event.title} artist={booking.event.artist} />
                  <span className="booking-date">
                    <strong>{date.day}</strong>
                    <small>{date.month}</small>
                  </span>
                </Link>
                <div className="booking-info">
                  <div className="booking-info-top">
                    <span className="category-chip">{booking.event.category || 'Live'}</span>
                    <StatusBadge status={booking.status} />
                    {hasEnded && booking.status === 'confirmed' && <span className="past-chip">Past event</span>}
                  </div>
                  <Link to={`/booking/${booking.reference}`} className="booking-title">
                    <h3>{booking.event.title}</h3>
                  </Link>
                  <p className="booking-artist">{booking.event.artist}</p>
                  <div className="booking-meta">
                    <span>
                      <CalendarDays size={14} /> {formatDate(booking.event.startsAt)} · {formatTime(booking.event.startsAt)}
                    </span>
                    <span>
                      <MapPin size={14} /> {booking.event.venue}, {booking.event.city}
                    </span>
                  </div>
                  <div className="booking-seats">
                    {booking.seats.length > 0 ? (
                      groups.map((group) => (
                        <span key={group.section}>
                          <em>{group.section}</em> {group.labels.join(' · ')}
                        </span>
                      ))
                    ) : (
                      <span className="muted-text">Seats released</span>
                    )}
                  </div>
                </div>
                <div className="booking-side">
                  <span className="booking-ref">#{booking.reference}</span>
                  <strong className="booking-total">{money(booking.totalCents)}</strong>
                  <Link to={`/booking/${booking.reference}`} className="btn btn-ghost btn-sm">
                    {booking.status === 'confirmed' ? 'View ticket' : 'View details'} <ArrowRight size={15} />
                  </Link>
                  {booking.status === 'confirmed' && !hasEnded && (
                    <span className="booking-hint">
                      <Clock3 size={13} /> Doors open before the show
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
