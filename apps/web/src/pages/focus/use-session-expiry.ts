import type { FocusState } from '@deskpulse/shared/focus';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { noteSessionEnd } from './session-end.js';

/** How long before the end the state is read once more, to know the session is still running. */
export const CONFIRM_LEAD_MS = 30_000;
/** The longest a timer sleeps: timers stand still while the computer is suspended. */
const MAX_SLEEP_MS = 60_000;
const FIRST_RETRY_MS = 2_000;
const STATE_KEY = ['focusState'];

/**
 * Ends a session on the clock, without polling. The time is compared at least once a minute and
 * whenever the window comes back or the network returns. Past the end time the state is over (the
 * service reports it so), whether or not a read gets through; the read that follows is retried
 * with a growing delay until it is answered.
 *
 * Returns the start time of the session that ran out, so a late answer cannot revive it.
 */
export function useSessionExpiry(state: FocusState | undefined): RefObject<string | undefined> {
  const queryClient = useQueryClient();
  const expired = useRef<string | undefined>(undefined);
  const [unread, setUnread] = useState(false);
  const startedAt = state?.active === true ? state.startedAt : undefined;
  const endsAt = state?.active === true ? state.endsAt : undefined;

  useEffect(() => {
    if (startedAt === undefined || endsAt === undefined) {
      return;
    }
    return watchEnd(queryClient, { startedAt, end: Date.parse(endsAt) }, () => {
      if (expired.current !== startedAt) {
        expired.current = startedAt;
        setUnread(true);
      }
    });
  }, [startedAt, endsAt, queryClient]);

  useEffect(() => {
    if (!unread) {
      return;
    }
    return readUntilAnswered(queryClient, () => setUnread(false));
  }, [unread, queryClient]);

  return expired;
}

function watchEnd(
  queryClient: QueryClient,
  { startedAt, end }: { readonly startedAt: string; readonly end: number },
  onExpired: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let confirming = false;
  const read = (): void => void queryClient.invalidateQueries({ queryKey: STATE_KEY });

  const check = (): void => {
    clearTimeout(timer);
    const left = end - Date.now();
    if (left <= 0) {
      // Still running shortly before the end means it ran the whole way.
      const readAt = queryClient.getQueryState(STATE_KEY)?.dataUpdatedAt ?? 0;
      if (readAt >= end - CONFIRM_LEAD_MS) {
        noteSessionEnd(queryClient, startedAt, end);
      }
      onExpired();
      queryClient.setQueryData(STATE_KEY, { active: false });
      return;
    }
    if (left <= CONFIRM_LEAD_MS && !confirming) {
      confirming = true;
      read();
    }
    const next = left > CONFIRM_LEAD_MS ? left - CONFIRM_LEAD_MS : left;
    timer = setTimeout(check, Math.min(next, MAX_SLEEP_MS));
  };
  const comeBack = (): void => {
    if (document.visibilityState === 'hidden') {
      return;
    }
    if (Date.now() < end) {
      read();
    }
    check();
  };

  check();
  document.addEventListener('visibilitychange', comeBack);
  window.addEventListener('focus', comeBack);
  window.addEventListener('online', comeBack);
  return (): void => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', comeBack);
    window.removeEventListener('focus', comeBack);
    window.removeEventListener('online', comeBack);
  };
}

function readUntilAnswered(queryClient: QueryClient, onAnswer: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const attempt = (delay: number): void => {
    queryClient
      .refetchQueries({ queryKey: STATE_KEY }, { throwOnError: true })
      .then(() => {
        if (!stopped) {
          onAnswer();
        }
      })
      .catch(() => {
        // The query cache has already raised the error toast.
        if (!stopped) {
          timer = setTimeout(() => attempt(Math.min(delay * 2, MAX_SLEEP_MS)), delay);
        }
      });
  };
  attempt(FIRST_RETRY_MS);
  return (): void => {
    stopped = true;
    clearTimeout(timer);
  };
}
