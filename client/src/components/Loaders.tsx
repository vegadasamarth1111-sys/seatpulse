export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <Spinner size={30} />
      <span>{label}…</span>
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`skeleton ${className}`} aria-hidden="true" />;
}

export function EventCardSkeleton() {
  return (
    <div className="event-card skeleton-card" aria-hidden="true">
      <Skeleton className="sk-poster" />
      <div className="sk-body">
        <Skeleton className="sk-line sk-line-sm" />
        <Skeleton className="sk-line" />
        <Skeleton className="sk-line sk-line-md" />
        <Skeleton className="sk-line sk-line-sm" />
      </div>
    </div>
  );
}
