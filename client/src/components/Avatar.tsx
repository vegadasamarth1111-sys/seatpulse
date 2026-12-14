import { initials } from '../lib/format';

export function Avatar({
  name,
  hue = 265,
  size = 'md',
  className = '',
}: {
  name: string;
  hue?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  return (
    <span
      className={`avatar avatar-${size} ${className}`}
      style={{
        background: `linear-gradient(135deg, hsl(${hue} 75% 58%), hsl(${(hue + 48) % 360} 78% 46%))`,
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
