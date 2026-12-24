import { useEffect, useState } from 'react';
import { shareOf, type Load } from './delivery';

/** Per cent of what somebody waits for. It never goes back, and the last one comes with the thing itself. */
export function useShare(load: Load | null): number {
  const [share, setShare] = useState(0);
  useEffect(() => {
    if (!load) return;
    const look = () => Math.min(99, Math.floor(shareOf(load) * 100));
    setShare(look());
    const timer = window.setInterval(() => setShare((before) => Math.max(before, look())), 200);
    return () => window.clearInterval(timer);
  }, [load]);
  return share;
}
