import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarRange,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { EventSummary, Pagination } from '../types';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue, useDocumentTitle } from '../hooks/useCountdown';
import { formatDate, formatTime, money } from '../lib/format';
import { Poster } from '../components/Poster';
import { StatusBadge } from '../components/Badges';
import { Skeleton } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';

const statusFilters = [
  { value: '', label: 'All statuses' },
  { value: 'published', label: 'On sale' },
  { value: 'draft', label: 'Drafts' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function AdminEventsPage() {
  useDocumentTitle('Studio events');
  const toast = useToast();
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ total: 0, page: 1, limit: 12, pages: 1 });
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<EventSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.admin.events({ q: debouncedQ, status, page, limit: 12 });
      setEvents(response.events);
      setPagination(response.pagination);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, status]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.admin.deleteEvent(deleteTarget.id);
      toast.success(`"${deleteTarget.title}" was deleted.`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const publish = async (event: EventSummary) => {
    setBusyId(event.id);
    try {
      await api.admin.updateEvent(event.id, { status: 'published' });
      toast.success(`"${event.title}" is now on sale.`);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="studio-page">
      <header className="studio-page-head">
        <div>
          <p className="eyebrow">
            <CalendarRange size={13} /> Events
          </p>
          <h1>Your shows.</h1>
          <p>Create a layout, put it on sale, and watch seats move in real time.</p>
        </div>
        <Link to="/admin/events/new" className="btn btn-primary btn-sm">
          <Plus size={16} /> New event
        </Link>
      </header>

      <div className="studio-toolbar">
        <div className="search-bar compact">
          <Search size={17} />
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search events, artists, cities…"
            aria-label="Search events"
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
          <span className="result-count">{pagination.total} events</span>
        </div>
      </div>

      {loading ? (
        <div className="panel table-panel">
          {Array.from({ length: 5 }).map((_, index) => (
            <div className="sk-table-row" key={index}>
              <Skeleton className="sk-poster-xs" />
              <Skeleton className="sk-line sk-line-md" />
              <Skeleton className="sk-line" />
              <Skeleton className="sk-line sk-line-sm" />
            </div>
          ))}
        </div>
      ) : error ? (
        <EmptyState icon={<AlertCircle size={26} />} title="Could not load events" description={error}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => load()}>
            Try again
          </button>
        </EmptyState>
      ) : events.length === 0 ? (
        <EmptyState
          icon={<Sparkles size={26} />}
          title="No events here yet"
          description="Set up a seating plan and put your first show on sale. It takes about a minute."
        >
          <Link to="/admin/events/new" className="btn btn-primary btn-sm">
            <Plus size={15} /> Create an event
          </Link>
        </EmptyState>
      ) : (
        <div className="panel table-panel">
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Show</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Sales</th>
                  <th>Revenue</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const percent = Math.min(100, Math.round((event.soldSeats / Math.max(1, event.totalSeats)) * 100));
                  return (
                    <tr key={event.id}>
                      <td>
                        <div className="table-event">
                          <div className="table-poster">
                            <Poster src={event.imageUrl} title={event.title} artist={event.artist} />
                          </div>
                          <div>
                            <Link to={`/admin/events/${event.id}/edit`}>{event.title}</Link>
                            <span>
                              {event.artist} · {event.city}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="table-date">
                          <strong>{formatDate(event.startsAt)}</strong>
                          <span>{formatTime(event.startsAt)}</span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={event.status} />
                      </td>
                      <td>
                        <div className="table-sales">
                          <span>
                            {event.soldSeats.toLocaleString('en-IN')} / {event.totalSeats.toLocaleString('en-IN')}
                          </span>
                          <div className="progress-line">
                            <span style={{ width: `${percent}%` }} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <strong>{money(event.revenueCents || 0)}</strong>
                      </td>
                      <td>
                        <div className="table-actions">
                          {event.status === 'draft' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => publish(event)}
                              disabled={busyId === event.id}
                            >
                              Publish
                            </button>
                          )}
                          {event.status === 'published' && (
                            <Link className="icon-button small" to={`/events/${event.slug}`} target="_blank" title="View live page">
                              <ArrowUpRight size={15} />
                            </Link>
                          )}
                          <Link className="icon-button small" to={`/admin/events/${event.id}/edit`} title="Edit event">
                            <Pencil size={15} />
                          </Link>
                          <button
                            type="button"
                            className="icon-button small danger"
                            onClick={() => setDeleteTarget(event)}
                            title="Delete event"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.pages > 1 && (
            <div className="pagination">
              <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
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

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this event?"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" will be removed permanently. Events with bookings cannot be deleted — cancel them instead to refund buyers.`
            : ''
        }
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete event'}
            </button>
          </>
        }
      />
    </div>
  );
}
