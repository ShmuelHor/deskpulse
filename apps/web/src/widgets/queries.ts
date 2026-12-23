import type { LayoutPage } from '@deskpulse/shared/layouts/widget-catalog';
import { queryOptions, type UseQueryOptions } from '@tanstack/react-query';

import type { RouteOutput } from '../api/client.js';
import type { GatewayClient, GatewayRoutes } from '../api/gateway.js';

type SavedLayout = RouteOutput<GatewayRoutes['getLayout']>;

/** The query key of a page's saved layout. */
export function layoutQueryKey(page: LayoutPage): string[] {
  return ['getLayout', page];
}

/** A page's saved layout, or `null` when the user never arranged it: use the page's default. */
export function layoutQuery(
  client: GatewayClient,
  page: LayoutPage,
): UseQueryOptions<SavedLayout, Error, SavedLayout, string[]> {
  return queryOptions({
    queryKey: layoutQueryKey(page),
    queryFn: ({ signal }) => client.request('getLayout', { params: { page } }, signal),
  });
}
