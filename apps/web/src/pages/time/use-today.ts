import { useEffect, useState } from 'react';

/** The wait until the next local midnight. A day is 23 or 25 hours across a DST change. */
function msUntilNextDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

/**
 * The current day, for a page that stays open: it changes at local midnight, and when the
 * window comes back after a sleep that held the timer. No polling.
 */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = (): void => {
      const now = new Date();
      setToday((current) => (current.toDateString() === now.toDateString() ? current : now));
      clearTimeout(timer);
      timer = setTimeout(check, msUntilNextDay(now));
    };
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return (): void => {
      clearTimeout(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  return today;
}
