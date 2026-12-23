import { useEffect, useState } from 'react';

import { dayRangeOf } from './day-range.js';

/**
 * The current time, read again at local midnight and when the window is shown again (timers
 * stall while the computer sleeps). One timer a day, so it is not polling (SPEC §4.1).
 * A `pinned` time is returned as it is.
 */
export function useNow(pinned?: Date): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const read = (): void => setNow(new Date());
    const timer = setTimeout(read, dayRangeOf(now).endMs - Date.now());
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') {
        read();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return (): void => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [now]);

  return pinned ?? now;
}
