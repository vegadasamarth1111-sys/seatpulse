import { useEffect, useState } from 'react';
import { cx } from '../lib/format';

function hashHue(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 360;
  return hash;
}

export function Poster({
  src,
  title,
  artist,
  className,
  eager = false,
}: {
  src?: string | null;
  title: string;
  artist?: string;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const hue = hashHue(`${title}${artist || ''}`);

  if (src && !failed) {
    return (
      <div className={cx('poster', className)}>
        <img
          src={src}
          alt={`${title}${artist ? ` — ${artist}` : ''} poster`}
          loading={eager ? 'eager' : 'lazy'}
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={cx('poster', 'poster-fallback', className)}
      style={{
        background: `radial-gradient(120% 100% at 15% 0%, hsl(${hue} 78% 46% / 0.9), transparent 60%),
                     radial-gradient(100% 100% at 100% 100%, hsl(${(hue + 70) % 360} 80% 50% / 0.75), transparent 55%),
                     linear-gradient(155deg, #171426, #0b0b12 70%)`,
      }}
      role="img"
      aria-label={`${title} poster`}
    >
      <div className="poster-fallback-inner">
        <span className="poster-kicker">SEATPULSE · LIVE</span>
        <strong>{artist || title}</strong>
        <span className="poster-rule" />
        <span className="poster-title">{title}</span>
      </div>
    </div>
  );
}
