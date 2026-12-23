import type { FocusState } from '@deskpulse/shared/focus';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { type RefObject, useEffect, useRef, useState } from 'react';

import type { GatewayClient } from '../../api/gateway.js';
import { noteSessionEnd } from './session-end.js';

/** How long before the end the state is read once more, to know the session is still running. */
export const CONFIRM_LEAD_MS = 30_000;
/** The longest a timer sleeps: timers stand still while the computer is suspended. */
const MAX_SLEEP_MS = 60_000;
const FIRST_RETRY_MS = 2_000;
const SECOND_RETRY_MS = 4_000;
const LAST_RETRY_MS = 8_000;
/** The waits between the tries that follow a failed read at the end. Then it gives up. */
const RETRY_DELAYS_MS: readonly number[] = [FIRST_RETRY_MS, SECOND_RETRY_MS, LAST_RETRY_MS];
/** What tells that the window or the network is back. */
const RETURN_EVENTS = ['visibilitychange', 'focus', 'online'] as const;
const STATE_KEY = ['focusState'];

interface Session {
  readonly startedAt: string;
  readonly end: number;
}

/**
 * Ends a session on the clock, without polling. The time is compared at least once a minute and
 * whenever the window comes back or the network returns. Past the end time the state is over (the
 * service reports it so), whether or not a read gets through.
 *
 * Each session expires once. Returns its start time, so a late answer cannot revive it.
 */
export function useSessionExpiry(
  client: GatewayClient,
  state: FocusState | undefined,
): RefObject<string | undefined> {
  const queryClient = useQueryClient();
  const expired = useRef<string | undefined>(undefined);
  const [endings, setEndings] = useState(0);
  const startedAt = state?.active === true ? state.startedAt : undefined;
  const endsAt = state?.active === true ? state.endsAt : undefined;

  useEffect(() => {
    if (startedAt === undefined || endsAt === undefined) {
      return;
    }
    const session = { startedAt, end: Date.parse(endsAt) };
    return watchEnd(queryClient, client, session, () => {
      if (expired.current !== startedAt) {
        expired.current = startedAt;
        // Judged before the state is overwritten below, and never again for this session.
        if (wasStillRunning(queryClient, session)) {
          noteSessionEnd(queryClient, startedAt, session.end);
        }
        setEndings((count) => count + 1);
      }
      queryClient.setQueryData(STATE_KEY, { active: false });
    });
  }, [startedAt, endsAt, client, queryClient]);

  useEffect(() => {
    if (endings === 0) {
      return;
    }
    return readAfterEnd(queryClient, client);
  }, [endings, client, queryClient]);

  return expired;
}

/** Whether a read shortly before the end still found this session running. */
function wasStillRunning(queryClient: QueryClient, { startedAt, end }: Session): boolean {
  const query = queryClient.getQueryState<FocusState>(STATE_KEY);
  return (
    query?.data?.active === true &&
    query.data.startedAt === startedAt &&
    query.dataUpdatedAt >= end - CONFIRM_LEAD_MS
  );
}

/**
 * Reads the state outside the query, so that a failure raises no toast. An answer that is older
 * than what the cache holds by now is dropped.
 */
async function quietRead(queryClient: QueryClient, client: GatewayClient): Promise<boolean> {
  const askedAt = Date.now();
  try {
    const state = await client.request('focusState');
    if ((queryClient.getQueryState(STATE_KEY)?.dataUpdatedAt ?? 0) <= askedAt) {
      queryClient.setQueryData(STATE_KEY, state);
    }
    return true;
  } catch {
    // Expected while the services are down; the read through the query reports it once.
    return false;
  }
}

function onReturn(listener: () => void): () => void {
  const whenShown = (): void => {
    if (document.visibilityState !== 'hidden') {
      listener();
    }
  };
  const targetOf = (event: string): EventTarget =>
    event === 'visibilitychange' ? document : window;
  for (const event of RETURN_EVENTS) {
    targetOf(event).addEventListener(event, whenShown);
  }
  return (): void => {
    for (const event of RETURN_EVENTS) {
      targetOf(event).removeEventListener(event, whenShown);
    }
  };
}

/** Calls `onEnd` at the end time, and again if it is asked to watch a session already past it. */
function watchEnd(
  queryClient: QueryClient,
  client: GatewayClient,
  { end }: Session,
  onEnd: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let confirming = false;
  let ended = false;
  const read = (): void => void quietRead(queryClient, client);

  const check = (): void => {
    clearTimeout(timer);
    const left = end - Date.now();
    if (ended) {
      return;
    }
    if (left <= 0) {
      ended = true;
      onEnd();
      return;
    }
    if (left <= CONFIRM_LEAD_MS && !confirming) {
      confirming = true;
      read();
    }
    const next = left > CONFIRM_LEAD_MS ? left - CONFIRM_LEAD_MS : left;
    timer = setTimeout(check, Math.min(next, MAX_SLEEP_MS));
  };

  check();
  const stopListening = onReturn(() => {
    if (Date.now() < end) {
      read();
    }
    check();
  });
  return (): void => {
    clearTimeout(timer);
    stopListening();
  };
}

/**
 * The read that follows an end. The first goes through the query, which raises the toast and the
 * "not responding" banner; a few quiet tries follow. After those, only a return of the window or
 * the network asks again.
 */
function readAfterEnd(queryClient: QueryClient, client: GatewayClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopListening: (() => void) | undefined;
  let stopped = false;

  const finish = (): void => {
    stopped = true;
    clearTimeout(timer);
    stopListening?.();
  };
  const read = async (): Promise<void> => {
    if ((await quietRead(queryClient, client)) && !stopped) {
      finish();
    }
  };
  const retry = (attempt: number): void => {
    const delay = RETRY_DELAYS_MS[attempt];
    if (stopped) {
      return;
    }
    if (delay === undefined) {
      stopListening = onReturn(() => void read());
      return;
    }
    timer = setTimeout(() => void read().then(() => retry(attempt + 1)), delay);
  };

  queryClient
    .refetchQueries({ queryKey: STATE_KEY }, { throwOnError: true })
    .then(finish)
    // The query cache has already raised the toast.
    .catch(() => retry(0));
  return finish;
}
