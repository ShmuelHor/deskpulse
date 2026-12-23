import { queryOptions, type UseQueryOptions } from '@tanstack/react-query';

import type { RouteOutput } from '../../api/client.js';
import type { GatewayClient, GatewayRoutes } from '../../api/gateway.js';
import type { DayRange } from './day-range.js';

type Query<N extends keyof GatewayRoutes> = UseQueryOptions<
  RouteOutput<GatewayRoutes[N]>,
  Error,
  RouteOutput<GatewayRoutes[N]>,
  string[]
>;

/** The span of the battery history read for the cycle count: the last days that have a row. */
const BATTERY_TREND_DAYS = 30;

const iso = (ms: number): string => new Date(ms).toISOString();

/** Today's pressure readings and incidents. Process names in it are untrusted text. */
export function timelineQuery(client: GatewayClient, day: DayRange): Query<'systemTimeline'> {
  return queryOptions({
    queryKey: ['systemTimeline', day.date],
    queryFn: ({ signal }) =>
      client.request('systemTimeline', { query: { date: day.date } }, signal),
  });
}

/** The incidents of the seven days that end today, for the repeat offenders. */
export function weekIncidentsQuery(client: GatewayClient, day: DayRange): Query<'systemIncidents'> {
  const query = { from: iso(day.weekStartMs), to: iso(day.endMs) };
  return queryOptions({
    queryKey: ['systemIncidents', query.from, query.to],
    queryFn: ({ signal }) => client.request('systemIncidents', { query }, signal),
  });
}

/** The battery as it is now; `null` on a computer without one. */
export function batteryNowQuery(client: GatewayClient): Query<'batteryNow'> {
  return queryOptions({
    queryKey: ['batteryNow'],
    queryFn: ({ signal }) => client.request('batteryNow', undefined, signal),
  });
}

/** The daily battery history. */
export function batteryTrendQuery(client: GatewayClient): Query<'batteryHealthTrend'> {
  return queryOptions({
    queryKey: ['batteryHealthTrend', String(BATTERY_TREND_DAYS)],
    queryFn: ({ signal }) =>
      client.request('batteryHealthTrend', { query: { days: BATTERY_TREND_DAYS } }, signal),
  });
}

/** Which apps used the most power today. The end is midnight, so the key holds all day. */
export function powerByAppQuery(client: GatewayClient, day: DayRange): Query<'batteryPowerByApp'> {
  const query = { from: iso(day.startMs), to: iso(day.endMs) };
  return queryOptions({
    queryKey: ['batteryPowerByApp', query.from, query.to],
    queryFn: ({ signal }) => client.request('batteryPowerByApp', { query }, signal),
  });
}

/** The known apps, for showing names instead of ids. */
export function appsQuery(client: GatewayClient): Query<'listApps'> {
  return queryOptions({
    queryKey: ['listApps'],
    queryFn: ({ signal }) => client.request('listApps', undefined, signal),
  });
}
