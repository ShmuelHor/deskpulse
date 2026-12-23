import type { QueuedAlert } from '@deskpulse/shared/alerts';
import type { FocusState } from '@deskpulse/shared/focus';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { GatewayClient } from '../../api/gateway.js';
import { mergeAlerts } from './held-alerts.js';
import { alertQueueQuery, sessionAlertsQuery } from './queries.js';

export type RunningSession = Extract<FocusState, { active: true }>;

export interface EndedSession {
  readonly profileId: string;
  readonly startedAt: string;
  readonly endedAt: number;
  readonly alerts: readonly QueuedAlert[];
}

/** How long after the end time the state is read again, so the service has passed it too. */
const END_GRACE_MS = 1_000;

/**
 * Watches the running session: reads the state once when its end time passes, and reports the
 * session when it is over, however it ended. Switching profiles is not an end.
 */
export function useEndedSession(
  client: GatewayClient,
  state: FocusState | undefined,
): { readonly ended: EndedSession | undefined; readonly dismiss: () => void } {
  const queryClient = useQueryClient();
  const running = useRef<RunningSession | undefined>(undefined);
  const [ended, setEnded] = useState<EndedSession | undefined>(undefined);
  const active = state?.active === true ? state : undefined;
  const endsAt = active?.endsAt;

  useQuery({
    ...sessionAlertsQuery(client, active?.startedAt ?? ''),
    enabled: active !== undefined,
  });

  useEffect(() => {
    if (endsAt === undefined) {
      return;
    }
    const delay = Math.max(0, Date.parse(endsAt) - Date.now()) + END_GRACE_MS;
    const timer = setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: ['focusState'] }),
      delay,
    );
    return (): void => clearTimeout(timer);
  }, [endsAt, queryClient]);

  useEffect(() => {
    if (state === undefined) {
      return;
    }
    if (state.active) {
      running.current = state;
      setEnded(undefined);
      return;
    }
    const session = running.current;
    if (session === undefined) {
      return;
    }
    running.current = undefined;
    const endedAt = Math.min(Date.now(), Date.parse(session.endsAt));
    const { profileId, startedAt } = session;
    const key = sessionAlertsQuery(client, startedAt).queryKey;
    // The queue may still hold what arrived since the last read, if nothing closed it yet.
    void queryClient
      .fetchQuery({ ...alertQueueQuery(client), staleTime: 0 })
      .then(({ items }) => items)
      .catch(() => [])
      .then((items) => {
        const seen = queryClient.getQueryData<QueuedAlert[]>(key) ?? [];
        const alerts = mergeAlerts(seen, items).filter(
          (item) => Date.parse(item.queuedAt) >= Date.parse(startedAt),
        );
        setEnded({ profileId, startedAt, endedAt, alerts });
      });
  }, [state, client, queryClient]);

  const dismiss = useCallback((): void => setEnded(undefined), []);
  return { ended, dismiss };
}
