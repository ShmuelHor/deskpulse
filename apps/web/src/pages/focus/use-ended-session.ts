import type { QueuedAlert } from '@deskpulse/shared/alerts';
import type { FocusState } from '@deskpulse/shared/focus';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { GatewayClient } from '../../api/gateway.js';
import { mergeAlerts } from './held-alerts.js';
import { alertQueueQuery, sessionAlertsQuery } from './queries.js';
import { sessionEndKey } from './session-end.js';
import { useSessionExpiry } from './use-session-expiry.js';

export type RunningSession = Extract<FocusState, { active: true }>;

export interface EndedSession {
  readonly profileId: string;
  readonly startedAt: string;
  /** Absent when the web cannot know it: the session was stopped somewhere else. */
  readonly endedAt: number | undefined;
  readonly alerts: readonly QueuedAlert[];
}

/**
 * Watches the running session and reports it when it is over, however it ended. Switching profiles is not an end.
 */
export function useEndedSession(
  client: GatewayClient,
  state: FocusState | undefined,
): { readonly ended: EndedSession | undefined; readonly dismiss: () => void } {
  const queryClient = useQueryClient();
  const running = useRef<RunningSession | undefined>(undefined);
  const [ended, setEnded] = useState<EndedSession | undefined>(undefined);
  const active = state?.active === true ? state : undefined;
  const expired = useSessionExpiry(client, state);

  useQuery({
    ...sessionAlertsQuery(client, active?.startedAt ?? ''),
    enabled: active !== undefined,
  });

  useEffect(() => {
    if (state === undefined) {
      return;
    }
    if (state.active) {
      if (state.startedAt === expired.current) {
        return;
      }
      running.current = state;
      setEnded(undefined);
      return;
    }
    const session = running.current;
    if (session === undefined) {
      return;
    }
    running.current = undefined;
    const { profileId, startedAt } = session;
    const endedAt = queryClient.getQueryData<number>(sessionEndKey(startedAt));
    const key = sessionAlertsQuery(client, startedAt).queryKey;
    // The queue may still hold what arrived since the last read, if nothing closed it yet. It is
    // read outside the query: during an outage the state read has already raised the toast.
    void client
      .request('focusQueue')
      .then((queue) => {
        queryClient.setQueryData(alertQueueQuery(client).queryKey, queue);
        return queue.items;
      })
      .catch(() => [])
      .then((items) => {
        // A session started elsewhere meanwhile: the old summary must not cover it.
        if (running.current !== undefined) {
          return;
        }
        const seen = queryClient.getQueryData<QueuedAlert[]>(key) ?? [];
        const alerts = mergeAlerts(seen, items).filter(
          (item) => Date.parse(item.queuedAt) >= Date.parse(startedAt),
        );
        setEnded({ profileId, startedAt, endedAt, alerts });
      });
  }, [state, client, queryClient, expired]);

  const dismiss = useCallback((): void => setEnded(undefined), []);
  return { ended, dismiss };
}
