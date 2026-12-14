import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, MapPin } from 'lucide-react';
import type { EventSummary } from '../types';
import { availabilityLabel, cx, dateParts, formatTime, money, relativeFromNow } from '../lib/format';
import { Poster } from './Poster';

export function EventCard({ event }: { event: EventSummary }) {
  const date = dateParts(event.startsAt);
  const availability = availabilityLabel(event.availableSeats, event.totalSeats);
  const filled = Math.min(100, Math.round(((event.soldSeats + event.heldSeats) / Math.max(1, event.totalSeats)) * 100));

  return (
    <Link to={`/events/${event.slug}`} className="event-card">
      <div className="event-card-poster">
        <Poster src={event.imageUrl} title={event.title} artist={event.artist} />
        <span className="date-badge" aria-label={date.weekday}>
          <span>{date.day}</span>
          <small>{date.month}</small>
        </span>
        <span className="category-chip">{event.category}</span>
        <span className={`availability-chip tone-${availability.tone}`}>{availability.label}</span>
      </div>
      <div className="event-card-body">
        <div className="event-card-title">
          <div>
            <span className="artist-name">{event.artist}</span>
            <h3>{event.title}</h3>
          </div>
          <span className="card-arrow">
            <ArrowUpRight size={18} />
          </span>
        </div>
        <div className="event-meta">
          <span>
            <CalendarDays size={14} /> {relativeFromNow(event.startsAt)} · {formatTime(event.startsAt)}
          </span>
          <span>
            <MapPin size={14} /> {event.venue}, {event.city}
          </span>
        </div>
        <div className="event-card-foot">
          <div>
            <small>From</small>
            <strong>{money(event.priceFromCents)}</strong>
          </div>
          <div className="mini-progress" aria-hidden="true">
            <span className={cx('mini-progress-fill', availability.tone === 'hot' && 'hot')} style={{ width: `${Math.max(4, filled)}%` }} />
          </div>
        </div>
      </div>
    </Link>
  );
}
