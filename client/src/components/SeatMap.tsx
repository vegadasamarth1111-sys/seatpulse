import { useMemo, type CSSProperties } from 'react';
import { Crown, Star, Sparkles, Armchair } from 'lucide-react';
import type { Seat } from '../types';
import { cx } from '../lib/format';

const categoryIcon = {
  vip: Crown,
  premium: Star,
  standard: Armchair,
  balcony: Sparkles,
};

export function SeatMap({
  seats,
  selected,
  ownHeldSeatIds,
  onToggle,
  size = 22,
}: {
  seats: Seat[];
  selected: Set<number>;
  ownHeldSeatIds: Set<number>;
  onToggle: (seat: Seat) => void;
  size?: number;
}) {
  const rows = useMemo(() => {
    const map = new Map<number, { row: string; seats: Seat[] }>();
    for (const seat of seats) {
      if (!map.has(seat.rowIndex)) map.set(seat.rowIndex, { row: seat.row, seats: [] });
      map.get(seat.rowIndex)!.seats.push(seat);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, value]) => ({ ...value, seats: value.seats.sort((a, b) => a.number - b.number) }));
  }, [seats]);

  return (
    <div className="seat-map" style={{ '--seat-size': `${size}px` } as CSSProperties}>
      <div className="stage-wrap">
        <div className="stage-bar">
          <span>STAGE</span>
        </div>
        <span className="stage-glow" aria-hidden="true" />
      </div>

      <div className="seat-scroll" tabIndex={0} aria-label="Seat map, scrollable">
        <div className="seat-rows">
          {rows.map((row) => (
            <div className="seat-row" key={row.row}>
              <span className="row-label">{row.row}</span>
              <div className="row-seats">
                {row.seats.map((seat) => {
                  const isSelected = selected.has(seat.id);
                  const isOwn = seat.status === 'held' && ownHeldSeatIds.has(seat.id);
                  const disabled = seat.status === 'held' || seat.status === 'sold' || seat.status === 'blocked';
                  const statusLabel =
                    seat.status === 'sold'
                      ? 'sold'
                      : seat.status === 'held'
                        ? isOwn
                          ? 'held by you'
                          : 'on hold'
                        : seat.status === 'blocked'
                          ? 'unavailable'
                          : 'available';
                  return (
                    <button
                      type="button"
                      key={seat.id}
                      className={cx(
                        'seat',
                        `seat-${seat.status}`,
                        isSelected && 'seat-selected',
                        isOwn && 'seat-own',
                        seat.category === 'vip' && 'seat-vip',
                      )}
                      disabled={disabled}
                      aria-pressed={isSelected}
                      aria-label={`Row ${seat.row}, seat ${seat.number}, ${statusLabel}${
                        isSelected ? ', selected' : ''
                      }`}
                      title={`${seat.section} · Row ${seat.row} · Seat ${seat.number} · ${statusLabel}`}
                      onClick={() => onToggle(seat)}
                    >
                      {seat.number}
                    </button>
                  );
                })}
              </div>
              <span className="row-label">{row.row}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SeatLegend() {
  return (
    <div className="seat-legend" aria-label="Seat map legend">
      <span>
        <i className="legend-seat available" /> Available
      </span>
      <span>
        <i className="legend-seat selected" /> Selected
      </span>
      <span>
        <i className="legend-seat held" /> On hold
      </span>
      <span>
        <i className="legend-seat sold" /> Sold
      </span>
      <span>
        <i className="legend-seat blocked" /> Unavailable
      </span>
    </div>
  );
}

export function SectionIcon({ category, size = 16 }: { category: string; size?: number }) {
  const Icon = categoryIcon[category as keyof typeof categoryIcon] || Armchair;
  return <Icon size={size} />;
}
