import type { Booking } from '../types';

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function icsDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function downloadCalendarInvite(booking: Booking): void {
  const start = booking.event.startsAt;
  const end = new Date(new Date(start).getTime() + 3 * 60 * 60 * 1000).toISOString();
  const seatList = booking.seatLabels.join(', ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SeatPulse//Tickets//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${booking.reference}@seatpulse.local`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${escapeIcs(`${booking.event.title} — ${booking.event.artist}`)}`,
    `LOCATION:${escapeIcs(`${booking.event.venue}, ${booking.event.city}`)}`,
    `DESCRIPTION:${escapeIcs(
      `SeatPulse booking ${booking.reference}. Seats: ${seatList || 'General admission'}. Total: ₹${Math.round(
        booking.totalCents / 100,
      )}.`,
    )}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `seatpulse-${booking.reference}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
