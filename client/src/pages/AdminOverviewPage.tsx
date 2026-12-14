import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarRange,
  Clock3,
  IndianRupee,
  Plus,
  RefreshCw,
  Sparkles,
  Ticket,
  Timer,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Stats } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import { formatDate, formatTime, money } from '../lib/format';
import { StatusBadge } from '../components/Badges';
import { Skeleton } from '../components/Loaders';
import { Countdown } from '../components/Countdown';
import { EmptyState } from '../components/EmptyState';

const weekday = (day: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(new Date(day));

export function AdminOverviewPage() {
  useDocumentTitle('Studio overview');
  const { user } = useAuth();
  const toast = useToast();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const response = await api.admin.stats();
      setStats(response);
      setUpdatedAt(new Date());
      setError('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const manualRefresh = async () => {
    await load(true);
    toast.success('Studio data refreshed.');
  };

  if (loading) {
    return (
      <div className="studio-page">
        <div className="studio-page-head">
          <Skeleton className="sk-line sk-line-sm" />
          <Skeleton className="sk-line sk-line-lg" />
        </div>
        <div className="stat-grid">
          {Array.from({ length: 4 }).map((_, index) => (
            <div className="stat-card" key={index}>
              <Skeleton className="sk-line sk-line-sm" />
              <Skeleton className="sk-line sk-line-lg" />
              <Skeleton className="sk-line" />
            </div>
          ))}
        </div>
        <div className="studio-split">
          <div className="panel">
            <Skeleton className="sk-line sk-line-md" />
            <Skeleton className="sk-chart" />
          </div>
          <div className="panel">
            <Skeleton className="sk-line sk-line-md" />
            <Skeleton className="sk-block" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <EmptyState
        icon={<Activity size={26} />}
        title="Studio is unavailable"
        description={error || 'The dashboard could not be loaded.'}
      >
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => load()}>
          Try again
        </button>
      </EmptyState>
    );
  }

  const isAdmin = stats.scope === 'admin';
  const maxRevenue = Math.max(1, ...stats.series.map((day) => day.revenueCents));

  return (
    <div className="studio-page">
      <header className="studio-page-head">
        <div>
          <p className="eyebrow">
            <Sparkles size={13} /> {isAdmin ? 'Admin console' : 'Organizer studio'}
          </p>
          <h1>Tonight&apos;s numbers.</h1>
          <p>
            {isAdmin
              ? 'Every show, every rupee and every seat across the platform.'
              : `The live pulse of ${user?.name.split(' ')[0]}'s shows.`}
            {updatedAt && <span className="updated-stamp"> Updated {updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>}
          </p>
        </div>
        <div className="studio-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={manualRefresh} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} /> Refresh
          </button>
          <Link to="/admin/events/new" className="btn btn-primary btn-sm">
            <Plus size={16} /> New event
          </Link>
        </div>
      </header>

      <div className="stat-grid">
        <article className="stat-card stat-revenue">
          <span className="stat-icon">
            <IndianRupee size={19} />
          </span>
          <span className="stat-label">Confirmed revenue</span>
          <strong>{money(stats.revenueCents)}</strong>
          <span className="stat-foot">
            <TrendingUp size={14} /> {money(stats.today.revenueCents)} today
          </span>
        </article>
        <article className="stat-card">
          <span className="stat-icon purple">
            <Ticket size={19} />
          </span>
          <span className="stat-label">Tickets sold</span>
          <strong>{stats.counts.ticketsSold.toLocaleString('en-IN')}</strong>
          <span className="stat-foot">
            <Activity size={14} /> {stats.counts.bookings} confirmed bookings
          </span>
        </article>
        <article className="stat-card">
          <span className="stat-icon amber">
            <Timer size={19} />
          </span>
          <span className="stat-label">Seats on hold</span>
          <strong>{stats.counts.seatsHeld.toLocaleString('en-IN')}</strong>
          <span className="stat-foot">
            <Clock3 size={14} /> {stats.counts.activeHolds} live holds
          </span>
        </article>
        <article className="stat-card">
          <span className="stat-icon cyan">
            <Users size={19} />
          </span>
          <span className="stat-label">{isAdmin ? 'Registered users' : 'Customers'}</span>
          <strong>{stats.counts.users.toLocaleString('en-IN')}</strong>
          <span className="stat-foot">
            <CalendarRange size={14} /> {stats.counts.publishedEvents} shows on sale
          </span>
        </article>
      </div>

      <div className="studio-split">
        <div className="panel chart-panel">
          <div className="panel-head compact">
            <div>
              <p className="eyebrow">Last 7 days</p>
              <h3>Sales momentum</h3>
            </div>
            <span className="panel-badge">{money(stats.series.reduce((sum, day) => sum + day.revenueCents, 0))}</span>
          </div>
          <div className="bar-chart" role="img" aria-label="Revenue for the last seven days">
            {stats.series.map((day) => {
              const height = Math.max(4, Math.round((day.revenueCents / maxRevenue) * 100));
              return (
                <div className="bar-col" key={day.day} title={`${formatDate(day.day)}: ${money(day.revenueCents)} from ${day.bookings} bookings`}>
                  <span className="bar-value">{day.revenueCents > 0 ? money(day.revenueCents) : '—'}</span>
                  <div className="bar-track">
                    <span style={{ height: `${height}%` }} className={day.revenueCents === 0 ? 'empty' : ''} />
                  </div>
                  <small>{weekday(day.day)}</small>
                  <em>{day.bookings} bkgs</em>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel live-holds-panel">
          <div className="panel-head compact">
            <div>
              <p className="eyebrow">Right now</p>
              <h3>Live holds</h3>
            </div>
            <span className="live-badge live-live">
              <span className="live-dot" /> Live
            </span>
          </div>
          {stats.liveHolds.length === 0 ? (
            <p className="muted-text small-pad">No active holds. The next seat claim will appear here instantly.</p>
          ) : (
            <div className="hold-mini-list">
              {stats.liveHolds.map((hold) => (
                <div className="hold-mini" key={hold.token}>
                  <span className="hold-mini-icon">
                    <Timer size={15} />
                  </span>
                  <div>
                    <strong>{hold.userName}</strong>
                    <span>
                      {hold.seatCount} seats · {hold.eventTitle}
                    </span>
                  </div>
                  <Countdown expiresAt={hold.expiresAt} className="mini-countdown" />
                </div>
              ))}
            </div>
          )}
          <Link to="/admin/bookings" className="panel-link">
            All bookings <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      <div className="studio-split">
        <div className="panel">
          <div className="panel-head compact">
            <div>
              <p className="eyebrow">Top performances</p>
              <h3>Shows by seats sold</h3>
            </div>
            <Link to="/admin/events" className="text-link small">
              Manage <ArrowRight size={14} />
            </Link>
          </div>
          {stats.topEvents.length === 0 ? (
            <p className="muted-text small-pad">Create your first event to see performance here.</p>
          ) : (
            <div className="top-events">
              {stats.topEvents.map((event, index) => {
                const percent = Math.min(100, Math.round((event.soldSeats / Math.max(1, event.totalSeats)) * 100));
                return (
                  <div className="top-event" key={event.id}>
                    <span className="top-index">{String(index + 1).padStart(2, '0')}</span>
                    <div className="top-event-main">
                      <div className="top-event-head">
                        <strong>{event.title}</strong>
                        <span>{money(event.revenueCents)}</span>
                      </div>
                      <div className="progress-line">
                        <span style={{ width: `${percent}%` }} />
                      </div>
                      <div className="top-event-foot">
                        <span>{formatDate(event.startsAt)}</span>
                        <span>
                          {event.soldSeats.toLocaleString('en-IN')} / {event.totalSeats.toLocaleString('en-IN')} sold
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-head compact">
            <div>
              <p className="eyebrow">Latest activity</p>
              <h3>Recent bookings</h3>
            </div>
            <Link to="/admin/bookings" className="text-link small">
              View all <ArrowRight size={14} />
            </Link>
          </div>
          {stats.recentBookings.length === 0 ? (
            <p className="muted-text small-pad">No bookings yet.</p>
          ) : (
            <div className="recent-list">
              {stats.recentBookings.map((booking) => (
                <Link to={`/booking/${booking.reference}`} className="recent-item" key={booking.reference}>
                  <span className="recent-avatar">
                    {booking.user.name
                      .split(' ')
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join('')}
                  </span>
                  <div className="recent-copy">
                    <strong>{booking.user.name}</strong>
                    <span>
                      {booking.event.title} · {formatDate(booking.event.startsAt)}
                    </span>
                  </div>
                  <div className="recent-meta">
                    <strong>{money(booking.totalCents)}</strong>
                    <StatusBadge status={booking.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
