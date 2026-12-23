import { queryOptions, type UseQueryOptions } from '@tanstack/react-query';

import type { RouteOutput } from '../../api/client.js';
import type { GatewayClient, GatewayRoutes } from '../../api/gateway.js';

type Output<N extends keyof GatewayRoutes> = RouteOutput<GatewayRoutes[N]>;

/** Time per day and per app of the week starting on `start`. */
export function weekQuery(
  client: GatewayClient,
  start: string,
): UseQueryOptions<Output<'week'>, Error, Output<'week'>, string[]> {
  return queryOptions({
    queryKey: ['week', start],
    queryFn: ({ signal }) => client.request('week', { query: { start } }, signal),
  });
}

/** The apps' display names. They come from the desktop: render them as text only. */
export function appsQuery(
  client: GatewayClient,
): UseQueryOptions<Output<'listApps'>, Error, Output<'listApps'>, string[]> {
  return queryOptions({
    queryKey: ['listApps'],
    queryFn: ({ signal }) => client.request('listApps', undefined, signal),
  });
}
