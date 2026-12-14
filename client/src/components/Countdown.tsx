import { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { formatCountdown } from '../lib/format';
import { useCountdown } from '../hooks/useCountdown';

export function Countdown({
  expiresAt,
  serverNow,
  className = '',
  onExpire,
}: {
  expiresAt: string;
  serverNow?: string | null;
  className?: string;
  onExpire?: () => void;
}) {
  const remaining = useCountdown(expiresAt, serverNow);
  const [fired, setFired] = useState(false);

  useEffect(() => {
    if (remaining <= 0 && !fired) {
      setFired(true);
      onExpire?.();
    }
    if (remaining > 0 && fired) setFired(false);
  }, [remaining, fired, onExpire]);

  return (
    <span className={`countdown ${remaining <= 60 ? 'is-critical' : ''} ${className}`}>
      <Clock3 size={15} />
      <span>{formatCountdown(remaining)}</span>
    </span>
  );
}

export function LiveBadge({ state }: { state: 'connecting' | 'live' | 'offline' }) {
  const label = state === 'live' ? 'Live' : state === 'connecting' ? 'Connecting' : 'Reconnecting';
  return (
    <span className={`live-badge live-${state}`} title="Seat availability updates in real time">
      <span className="live-dot" />
      {label}
    </span>
  );
}
