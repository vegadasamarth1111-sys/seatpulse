import { nowIso } from '../utils.js';

/**
 * In-process pub/sub for live seat updates (Server-Sent Events).
 * A single Node process fans out to every browser watching an event. For a
 * multi-instance deployment this would be backed by Redis pub/sub; the API
 * shape stays the same.
 */
const channels = new Map();

export function subscribe(eventId, res) {
  const key = String(eventId);
  if (!channels.has(key)) channels.set(key, new Set());
  channels.get(key).add(res);

  return () => {
    const set = channels.get(key);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) channels.delete(key);
  };
}

export function subscriberCount(eventId) {
  return channels.get(String(eventId))?.size ?? 0;
}

export function publishSeats(eventId, seats) {
  if (!seats.length) return;
  const set = channels.get(String(eventId));
  if (!set || set.size === 0) return;

  const payload = {
    seats: seats.map((seat) => ({ id: Number(seat.id), status: seat.status })),
    at: nowIso(),
  };
  const frame = `event: seats\ndata: ${JSON.stringify(payload)}\n\n`;

  for (const res of set) {
    try {
      if (!res.writableEnded) res.write(frame);
    } catch {
      set.delete(res);
    }
  }
}

export function broadcastRefresh(eventId) {
  const set = channels.get(String(eventId));
  if (!set) return;
  const frame = `event: refresh\ndata: ${JSON.stringify({ at: nowIso() })}\n\n`;
  for (const res of set) {
    try {
      if (!res.writableEnded) res.write(frame);
    } catch {
      set.delete(res);
    }
  }
}

export function closeAllStreams() {
  for (const set of channels.values()) {
    for (const res of set) {
      try {
        res.end();
      } catch {
        // ignored during shutdown
      }
    }
  }
  channels.clear();
}
