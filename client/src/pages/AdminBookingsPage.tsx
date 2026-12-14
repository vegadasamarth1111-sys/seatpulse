import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  RefreshCw,
  Search,
  Ticket,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AdminHold, Booking, Pagination } from '../types';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue, useDocumentTitle } from '../hooks/useCountdown';
import { formatDate, formatTime, money } from '../lib/format';
import { StatusBadge } from '../components/Badges';
import { Skeleton } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';
import { Countdown } from '../components/Countdown';
import { Avatar } from '../components/Avatar';

const statusFilters = [
  { value: '', label: 'All bookings' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'refunded', label: 'Refunded' },
];

type Tab = 'bookings' | 'holds';

export function AdminBookingsPage() {
  useDocumentTitle('Studio bookings');
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('bookings');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ total: 0, page: 1, limit: 12, pages: 1 });
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [holds, setHolds] = useState<AdminHold[]>([]);
  const [holdsLoading, setHoldsLoading] = useState(true);
  const [holdsError, setHoldsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.admin.bookings({ q: debouncedQ, status, page, limit: 12 });
      setBookings(response.bookings);
      setPagination(response.pagination);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, status, page]);

  const loadHolds = useCallback(async (quiet = false) => {
    if (!quiet) setHoldsLoading(true);
    else setRefreshing(true);
    setHoldsError('');
    try {
      const response = await api.admin.holds();
      setHolds(response.holds);
    } catch (err) {
      setHoldsError((err as Error).message);
    } finally {
      setHoldsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, status]);

  useEffect(() => {
    if (tab === 'holds') void loadHolds();
  }, [tab, loadHolds]);

  const refreshHolds = async () => {
    await loadHolds(true);
    toast.success('Live holds refreshed.');
  };

  const holdSubtotal = holds.reduce((sum, hold) => sum + hold.subtotalCents + hold.feeCents, 0);
  const holdSeats = holds.reduce((sum, hold) => sum + hold.seatCount, 0);

  return (
    <div className="studio-page">
      <header className="studio-page-head">
        <div>
          <p className="eyebrow">
            <Ticket size={13} /> Sales desk
          </p>
          <h1>Every booking, in order.</h1>
          <p>Search buyers, follow the money, and keep an eye on seats that are still being held.</p>
        </div>
        <div className="studio-actions">
          <Link to="/admin/events" className="btn btn-ghost btn-sm">
            Manage shows <ArrowUpRight size={15} />
          </Link>
        </div>
      </header>

      <div className="studio-tabs" role="tablist" aria-label="Bookings views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bookings'}
          className={`studio-tab ${tab === 'bookings' ? 'active' : ''}`}
          onClick={() => setTab('bookings')}
        >
          <Ticket size={16} /> Bookings
          <span>{pagination.total.toLocaleString('en-IN')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'holds'}
          className={`studio-tab ${tab === 'holds' ? 'active' : ''}`}
          onClick={() => setTab('holds')}
        >
          <Timer size={16} /> Live holds
          <span>{holds.length}</span>
        </button>
      </div>

      {tab === 'bookings' ? (
        <>
          <div className="studio-toolbar">
            <div className="search-bar compact">
              <Search size={17} />
              <input
                type="search"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Search reference, buyer, email or show…"
                aria-label="Search bookings"
              />
              {q && (
                <button type="button" className="search-clear" onClick={() => setQ('')} aria-label="Clear search">
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="filter-selects">
              <label className="select-wrap">
                <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status">
                  {statusFilters.map((filter) => (
                    <option key={filter.value} value={filter.value}>
                      {filter.label}
                    </option>
                  ))}
                </select>
              </label>
              <span className="result-count">{pagination.total} bookings</span>
            </div>
          </div>

          {loading ? (
            <div className="panel table-panel">
              {Array.from({ length: 6 }).map((_, index) => (
                <div className="sk-table-row" key={index}>
                  <Skeleton className="sk-line sk-line-sm" />
                  <Skeleton className="sk-line sk-line-md" />
                  <Skeleton className="sk-line" />
                  <Skeleton className="sk-line sk-line-sm" />
                </div>
              ))}
            </div>
          ) : error ? (
            <EmptyState icon={<AlertCircle size={26} />} title="Could not load bookings" description={error}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadBookings()}>
                Try again
              </button>
            </EmptyState>
          ) : bookings.length === 0 ? (
            <EmptyState
              icon={<Ticket size={26} />}
              title="No bookings match that search"
              description="Try a different reference, buyer or status. New sales will appear here the moment they are paid."
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setQ('');
                  setStatus('');
                }}
              >
                Clear filters
              </button>
            </EmptyState>
          ) : (
            <div className="panel table-panel">
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Buyer</th>
                      <th>Show</th>
                      <th>Seats</th>
                      <th>Paid</th>
                      <th>Booked</th>
                      <th>Status</th>
                      <th className="align-right">Ticket</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>
                          <Link to={`/booking/${booking.reference}`} className="mono-link">
                            #{booking.reference}
                          </Link>
                        </td>
                        <td>
                          {booking.user ? (
                            <div className="table-person">
                              <Avatar name={booking.user.name} hue={(booking.user.id * 47) % 360} size="sm" />
                              <div>
                                <strong>{booking.user.name}</strong>
                                <span>{booking.user.email}</span>
                              </div>
                            </div>
                          ) : (
                            <span className="muted-text">—</span>
                          )}
                        </td>
                        <td>
                          <div className="table-event-text">
                            <Link to={`/events/${booking.event.slug}`}>{booking.event.title}</Link>
                            <span>{formatDate(booking.event.startsAt)}</span>
                          </div>
                        </td>
                        <td>
                          <div className="table-seats">
                            <strong>{booking.seatCount}</strong>
                            <span>{booking.seatLabels.slice(0, 3).join(' · ')}{booking.seatLabels.length > 3 ? '…' : ''}</span>
                          </div>
                        </td>
                        <td>
                          <strong>{money(booking.totalCents)}</strong>
                        </td>
                        <td>
                          <div className="table-date">
                            <strong>{formatDate(booking.createdAt)}</strong>
                            <span>{formatTime(booking.createdAt)}</span>
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={booking.status} />
                        </td>
                        <td>
                          <div className="table-actions">
                            <Link className="icon-button small" to={`/booking/${booking.reference}`} title="Open ticket">
                              <ArrowUpRight size={15} />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pagination.pages > 1 && (
                <div className="pagination">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page <strong>{pagination.page}</strong> of {pagination.pages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={page >= pagination.pages}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="hold-summary-row">
            <div className="hold-summary-card">
              <span className="stat-icon amber">
                <Timer size={18} />
              </span>
              <div>
                <span>Active holds</span>
                <strong>{holds.length}</strong>
              </div>
            </div>
            <div className="hold-summary-card">
              <span className="stat-icon purple">
                <Users size={18} />
              </span>
              <div>
                <span>Seats reserved</span>
                <strong>{holdSeats}</strong>
              </div>
            </div>
            <div className="hold-summary-card">
              <span className="stat-icon cyan">
                <Ticket size={18} />
              </span>
              <div>
                <span>Value in flight</span>
                <strong>{money(holdSubtotal)}</strong>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm hold-refresh" onClick={refreshHolds} disabled={refreshing}>
              <RefreshCw size={15} className={refreshing ? 'spin' : ''} /> Refresh
            </button>
          </div>

          {holdsLoading ? (
            <div className="panel table-panel">
              {Array.from({ length: 4 }).map((_, index) => (
                <div className="sk-table-row" key={index}>
                  <Skeleton className="sk-line sk-line-sm" />
                  <Skeleton className="sk-line sk-line-md" />
                  <Skeleton className="sk-line" />
                </div>
              ))}
            </div>
          ) : holdsError ? (
            <EmptyState icon={<AlertCircle size={26} />} title="Could not load live holds" description={holdsError}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadHolds()}>
                Try again
              </button>
            </EmptyState>
          ) : holds.length === 0 ? (
            <EmptyState
              icon={<Timer size={26} />}
              title="No seats are being held"
              description="When a buyer starts checkout, their seats and countdown appear here in real time."
            />
          ) : (
            <div className="panel table-panel">
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Buyer</th>
                      <th>Show</th>
                      <th>Seats</th>
                      <th>Value</th>
                      <th>Started</th>
                      <th>Expires in</th>
                    </tr>
                  </thead>
                  <tbody>
                    {holds.map((hold) => (
                      <tr key={hold.token}>
                        <td>
                          <div className="table-person">
                            <Avatar name={hold.user.name} hue={(hold.user.name.length * 39) % 360} size="sm" />
                            <div>
                              <strong>{hold.user.name}</strong>
                              <span>{hold.user.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="table-event-text">
                            <Link to={`/events/${hold.eventSlug}`}>{hold.eventTitle}</Link>
                            <span className="mono-text">{hold.token}</span>
                          </div>
                        </td>
                        <td>
                          <strong>{hold.seatCount}</strong>
                        </td>
                        <td>
                          <strong>{money(hold.subtotalCents + hold.feeCents)}</strong>
                          <span className="muted-text block-text">incl. {money(hold.feeCents)} fee</span>
                        </td>
                        <td>
                          <div className="table-date">
                            <strong>{formatDate(hold.createdAt)}</strong>
                            <span>{formatTime(hold.createdAt)}</span>
                          </div>
                        </td>
                        <td>
                          <Countdown expiresAt={hold.expiresAt} className="table-countdown" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
