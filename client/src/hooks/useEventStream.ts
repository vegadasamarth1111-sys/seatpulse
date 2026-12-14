import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../lib/api';
import type { Seat, SeatStatus } from '../types';

export type StreamState = 'connecting' | 'live' | 'offline';

interface SeatUpdate {
  id: number;
  status: SeatStatus;
}

export function useEventStream(slug: string | null, onSeats: (seats: SeatUpdate[]) => void) {
  const [state, setState] = useState<StreamState>('connecting');
  const handlerRef = useRef(onSeats);
  handlerRef.current = onSeats;

  useEffect(() => {
    if (!slug) return;
    setState('connecting');
    const source = new EventSource(`${API_BASE}/events/${encodeURIComponent(slug)}/stream`);

    const handleReady = () => setState('live');
    const handleSeats = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as { seats: SeatUpdate[] };
        if (Array.isArray(data.seats)) handlerRef.current(data.seats);
        setState('live');
      } catch {
        // Ignore malformed frames; the browser will reconnect if needed.
      }
    };

    source.addEventListener('ready', handleReady);
    source.addEventListener('seats', handleSeats as EventListener);
    source.onopen = () => setState('live');
    source.onerror = () => setState('offline');

    return () => {
      source.removeEventListener('ready', handleReady);
      source.removeEventListener('seats', handleSeats as EventListener);
      source.close();
    };
  }, [slug]);

  return state;
}

export function applySeatUpdates(seats: Seat[], updates: SeatUpdate[]): Seat[] {
  if (updates.length === 0) return seats;
  const map = new Map(updates.map((update) => [update.id, update.status]));
  let changed = false;
  const next = seats.map((seat) => {
    const status = map.get(seat.id);
    if (status && status !== seat.status) {
      changed = true;
      return { ...seat, status };
    }
    return seat;
  });
  return changed ? next : seats;
}
