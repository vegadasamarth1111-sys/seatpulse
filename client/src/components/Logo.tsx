import { Link } from 'react-router-dom';

export function Logo({ to = '/', compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className="logo" aria-label="SeatPulse home">
      <span className="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 34 34" role="img">
          <defs>
            <linearGradient id="logo-gradient" x1="0" y1="0" x2="34" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#a78bfa" />
              <stop offset="0.55" stopColor="#d946ef" />
              <stop offset="1" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
          <rect x="3" y="14" width="5" height="14" rx="2.5" fill="url(#logo-gradient)" />
          <rect x="12" y="7" width="5" height="21" rx="2.5" fill="url(#logo-gradient)" />
          <rect x="21" y="11" width="5" height="17" rx="2.5" fill="url(#logo-gradient)" />
          <circle cx="28" cy="6" r="2.4" fill="#67e8f9" />
        </svg>
      </span>
      {!compact && (
        <span className="logo-word">
          seat<span>pulse</span>
        </span>
      )}
    </Link>
  );
}
