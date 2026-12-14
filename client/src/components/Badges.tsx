import type { BookingStatus, Role } from '../types';

export function RoleBadge({ role }: { role: Role }) {
  const label = role === 'admin' ? 'Admin' : role === 'organizer' ? 'Organizer' : 'Guest';
  return <span className={`role-badge role-${role}`}>{label}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const labels: Record<string, string> = {
    confirmed: 'Confirmed',
    cancelled: 'Cancelled',
    refunded: 'Refunded',
    published: 'On sale',
    draft: 'Draft',
    active: 'Active',
    expired: 'Expired',
    completed: 'Paid',
    released: 'Released',
  };
  return (
    <span className={`status-badge status-${normalized}`}>
      <span className="status-dot" />
      {labels[normalized] || status}
    </span>
  );
}

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <StatusBadge status={status} />;
}
