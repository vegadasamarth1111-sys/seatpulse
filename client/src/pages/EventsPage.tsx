import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, MapPin, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api';
import type { EventSummary } from '../types';
import { useDebouncedValue, useDocumentTitle } from '../hooks/useCountdown';
import { EventCard } from '../components/EventCard';
import { EventCardSkeleton } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';

const SORTS = [
  { value: 'soonest', label: 'Soonest first' },
  { value: 'price', label: 'Lowest price' },
  { value: 'newest', label: 'Just announced' },
];

export function EventsPage() {
  useDocumentTitle('All shows');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const city = params.get('city') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'soonest';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebouncedValue(searchInput, 350);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 9, pages: 1 });
  const [filters, setFilters] = useState<{ cities: string[]; categories: string[] }>({ cities: [], categories: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const updateParams = (patch: Record<string, string | number | null>) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null || value === '' || value === undefined) next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    const current = params.get('q') || '';
    if (debouncedSearch !== current) {
      updateParams({ q: debouncedSearch, page: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.events
      .list({ q, city, category, sort, page, limit: 9 }, controller.signal)
      .then((response) => {
        setEvents(response.events);
        setPagination(response.pagination);
        if (response.filters) setFilters(response.filters);
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [q, city, category, sort, page, reloadKey]);

  const hasFilters = Boolean(q || city || category || sort !== 'soonest');
  const resetFilters = () => {
    setSearchInput('');
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className="events-page">
      <section className="page-hero">
        <div className="container">
          <p className="eyebrow">
            <Sparkles size={13} /> The box office
          </p>
          <h1>Find your next great night.</h1>
          <p className="page-hero-sub">
            Six shows, one city-hopping season. Every listing shows real-time availability from the live seat map.
          </p>
          <div className="search-bar">
            <Search size={19} />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search artists, venues or cities…"
              aria-label="Search shows"
            />
            {searchInput && (
              <button type="button" className="search-clear" onClick={() => setSearchInput('')} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
            <span className="search-hint">Live inventory</span>
          </div>
        </div>
      </section>

      <div className="container">
        <div className="filter-bar">
          <div className="filter-chips">
            <button
              type="button"
              className={`chip ${category === '' ? 'active' : ''}`}
              onClick={() => updateParams({ category: null, page: 1 })}
            >
              All genres
            </button>
            {filters.categories.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip ${category === item ? 'active' : ''}`}
                onClick={() => updateParams({ category: item, page: 1 })}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="filter-selects">
            <label className="select-wrap">
              <MapPin size={15} />
              <select value={city} onChange={(event) => updateParams({ city: event.target.value, page: 1 })}>
                <option value="">All cities</option>
                {filters.cities.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="select-wrap">
              <SlidersHorizontal size={15} />
              <select value={sort} onChange={(event) => updateParams({ sort: event.target.value, page: 1 })}>
                {SORTS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {hasFilters && (
              <button type="button" className="text-button" onClick={resetFilters}>
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="results-row">
          <span>
            {loading ? 'Loading shows…' : `${pagination.total} show${pagination.total === 1 ? '' : 's'} on sale`}
          </span>
          {(q || city || category) && (
            <span className="active-filters">
              {[q, city, category].filter(Boolean).map((item) => (
                <em key={item}>{item}</em>
              ))}
            </span>
          )}
        </div>

        {loading ? (
          <div className="event-grid">
            {Array.from({ length: 9 }).map((_, index) => (
              <EventCardSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <EmptyState icon={<AlertCircle size={26} />} title="Could not load shows" description={error}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadKey((value) => value + 1)}>
              Try again
            </button>
          </EmptyState>
        ) : events.length === 0 ? (
          <EmptyState
            icon={<Search size={26} />}
            title="Nothing matches that search"
            description="Try a different artist, city or genre. The next great night is probably one filter away."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={resetFilters}>
              Clear all filters
            </button>
          </EmptyState>
        ) : (
          <>
            <div className="event-grid">
              {events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
            {pagination.pages > 1 && (
              <div className="pagination">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: page - 1 })}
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
                  onClick={() => updateParams({ page: page + 1 })}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
