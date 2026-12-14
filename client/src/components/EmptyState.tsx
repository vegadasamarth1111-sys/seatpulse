import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionTo,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{description}</p>
      {actionLabel && actionTo && (
        <Link className="btn btn-primary btn-sm" to={actionTo}>
          {actionLabel}
        </Link>
      )}
      {children}
    </div>
  );
}
