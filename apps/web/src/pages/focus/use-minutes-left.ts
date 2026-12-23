import { useEffect, useReducer } from 'react';

import { MS_PER_MINUTE, minutesLeft } from './time-left.js';

/**
 * Minutes left until `endsAt`, redrawn when the number changes: one timer per minute and no
 * requests (SPEC §4.6). Returns 0 without an end time.
 */
export function useMinutesLeft(endsAt: string | undefined): number {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const minutes = endsAt === undefined ? 0 : minutesLeft(endsAt, new Date());
  useEffect(() => {
    if (endsAt === undefined || minutes === 0) {
      return;
    }
    const remaining = Date.parse(endsAt) - Date.now();
    const timer = setTimeout(redraw, remaining % MS_PER_MINUTE || MS_PER_MINUTE);
    return (): void => clearTimeout(timer);
  }, [endsAt, minutes]);
  return minutes;
}
