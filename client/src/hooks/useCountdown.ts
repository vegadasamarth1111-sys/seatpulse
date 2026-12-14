import { useEffect, useRef, useState } from 'react';

export function useCountdown(targetIso: string | null | undefined, serverNowIso?: string | null) {
  const offsetRef = useRef(0);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (serverNowIso) {
      offsetRef.current = new Date(serverNowIso).getTime() - Date.now();
    }
  }, [serverNowIso]);

  useEffect(() => {
    if (!targetIso) return;
    setTick((value) => value + 1);
    const timer = window.setInterval(() => setTick((value) => value + 1), 250);
    return () => window.clearInterval(timer);
  }, [targetIso]);

  if (!targetIso) return 0;
  const target = new Date(targetIso).getTime();
  return Math.max(0, Math.ceil((target - (Date.now() + offsetRef.current)) / 1000));
}

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · SeatPulse` : 'SeatPulse';
  }, [title]);
}
