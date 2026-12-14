export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrCompact = new Intl.NumberFormat('en-IN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function money(cents: number): string {
  return inr.format(Math.round(cents / 100));
}

export function compactNumber(value: number): string {
  return inrCompact.format(value);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatDateShort(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return `${formatDate(iso)} · ${formatTime(iso)}`;
}

export function dateParts(iso: string): { day: string; month: string; weekday: string } {
  const date = new Date(iso);
  return {
    day: new Intl.DateTimeFormat('en-IN', { day: '2-digit' }).format(date),
    month: new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(date).toUpperCase(),
    weekday: new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(date),
  };
}

export function relativeFromNow(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  const days = Math.round(diff / 86_400_000);
  if (diff < 0) return 'Already happened';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return `In ${days} days`;
  if (days < 30) return `In ${Math.ceil(days / 7)} weeks`;
  return `In ${Math.ceil(days / 30)} months`;
}

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function availabilityLabel(available: number, total: number): { label: string; tone: 'good' | 'warn' | 'hot' | 'out' } {
  if (available <= 0) return { label: 'Sold out', tone: 'out' };
  const ratio = available / Math.max(1, total);
  if (ratio <= 0.08) return { label: 'Almost gone', tone: 'hot' };
  if (ratio <= 0.22) return { label: 'Selling fast', tone: 'warn' };
  return { label: `${available.toLocaleString('en-IN')} seats left`, tone: 'good' };
}

export function toDateTimeLocal(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

export function groupSeatsBySection<T extends { section: string; label: string }>(seats: T[]): Array<{ section: string; labels: string[] }> {
  const groups = new Map<string, string[]>();
  for (const seat of seats) {
    if (!groups.has(seat.section)) groups.set(seat.section, []);
    groups.get(seat.section)!.push(seat.label);
  }
  return Array.from(groups.entries()).map(([section, labels]) => ({ section, labels }));
}

export function passwordScore(password: string): { score: number; label: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'];
  return { score: Math.min(score, 5), label: labels[Math.min(score, 5)] };
}
