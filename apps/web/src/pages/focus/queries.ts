import type { QueuedAlert } from '@deskpulse/shared/alerts';
import { queryOptions, type UseQueryOptions } from '@tanstack/react-query';

import type { RouteOutput } from '../../api/client.js';
import type { GatewayClient, GatewayRoutes } from '../../api/gateway.js';
import { mergeAlerts } from './held-alerts.js';

type Output<N extends keyof GatewayRoutes> = RouteOutput<GatewayRoutes[N]>;

/**
 * Whether focus is on, and for how long. It is not polled: it is re-read after a change here,
 * when the window gets the focus back, and once when the session's end time passes.
 */
export function focusStateQuery(
  client: GatewayClient,
): UseQueryOptions<Output<'focusState'>, Error, Output<'focusState'>, string[]> {
  return queryOptions({
    queryKey: ['focusState'],
    queryFn: ({ signal }) => client.request('focusState', undefined, signal),
  });
}

/** The focus profiles. Their app ids come from the desktop: render them as text only. */
export function profilesQuery(
  client: GatewayClient,
): UseQueryOptions<Output<'listProfiles'>, Error, Output<'listProfiles'>, string[]> {
  return queryOptions({
    queryKey: ['listProfiles'],
    queryFn: ({ signal }) => client.request('listProfiles', undefined, signal),
  });
}

/** The apps the agent discovered on the desktop, for choosing what a profile mutes. */
export function knownAppsQuery(
  client: GatewayClient,
): UseQueryOptions<Output<'listKnownApps'>, Error, Output<'listKnownApps'>, string[]> {
  return queryOptions({
    queryKey: ['listKnownApps'],
    queryFn: ({ signal }) => client.request('listKnownApps', undefined, signal),
  });
}

/** The alerts held back while focus is on. */
export function alertQueueQuery(
  client: GatewayClient,
): UseQueryOptions<Output<'focusQueue'>, Error, Output<'focusQueue'>, string[]> {
  return queryOptions({
    queryKey: ['focusQueue'],
    queryFn: ({ signal }) => client.request('focusQueue', undefined, signal),
  });
}

/**
 * Every alert seen held during one session, for the focus-end summary. The service empties its
 * queue when a session closes, so what was read before is kept and added to, never replaced.
 */
export function sessionAlertsQuery(
  client: GatewayClient,
  startedAt: string,
): UseQueryOptions<QueuedAlert[], Error, QueuedAlert[], string[]> {
  return queryOptions({
    queryKey: ['focusSessionAlerts', startedAt],
    queryFn: async ({ signal, client: queries, queryKey }) => {
      const { items } = await client.request('focusQueue', undefined, signal);
      return mergeAlerts(queries.getQueryData<QueuedAlert[]>(queryKey) ?? [], items);
    },
  });
}
