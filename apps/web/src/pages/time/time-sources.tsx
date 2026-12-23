import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import type { WidgetSource, WidgetSources } from '../../widgets/widget-types.js';
import { ByApp } from './by-app.js';
import { FocusWeek } from './focus-week.js';
import { appsQuery, weekQuery } from './queries.js';
import { weekDates } from './week.js';
import { WeekByDay } from './week-by-day.js';

interface Query<T> {
  readonly data: T | undefined;
  readonly isError: boolean;
  readonly refetch: () => unknown;
}

/**
 * A widget's state from the query it needs. Data already here stays up when a later
 * refetch fails.
 */
function sourceOf<T>(query: Query<T>, ready: (data: T) => WidgetSource): WidgetSource {
  if (query.data !== undefined) {
    return ready(query.data);
  }
  return query.isError
    ? { status: 'error', onRetry: (): void => void query.refetch() }
    : { status: 'loading' };
}

/** Two queries a widget needs together. One retry reads again everything that failed. */
function bothOf<T>(first: Query<T>, second: Query<T>): Query<readonly [T, T]> {
  return {
    data:
      first.data === undefined || second.data === undefined ? undefined : [first.data, second.data],
    isError: first.isError || second.isError,
    refetch: (): void => {
      for (const query of [first, second]) {
        if (query.isError) {
          void query.refetch();
        }
      }
    },
  };
}

/** A day that ended while the page was open makes the cached weeks out of date. */
function useRereadOnNewDay(day: string): void {
  const queryClient = useQueryClient();
  const seen = useRef(day);
  useEffect(() => {
    if (seen.current !== day) {
      seen.current = day;
      void queryClient.invalidateQueries({ queryKey: ['week'] });
    }
  }, [day, queryClient]);
}

/** The data and bodies of the Time page's widgets, on the reports API. */
export function useTimeSources(client: GatewayClient, now: Date): WidgetSources {
  const { t } = useTranslation('time');
  const { start, previousStart, todayIndex } = weekDates(now);
  useRereadOnNewDay(`${start}:${todayIndex}`);
  const week = useQuery(weekQuery(client, start));
  const previous = useQuery(weekQuery(client, previousStart));
  // Names only: without them the apps are still listed, by their IDs.
  const apps = useQuery(appsQuery(client));
  const names = new Map(apps.data?.items.map((app) => [app.id, app.name]));

  return {
    'week-by-day': sourceOf(bothOf(week, previous), ([current, last]) => ({
      status: 'ready',
      render: (props) => (
        <WeekByDay {...props} week={current} previous={last} todayIndex={todayIndex} />
      ),
    })),
    'by-app': sourceOf(week, (current) => ({
      status: 'ready',
      render: (props) => <ByApp {...props} week={current} todayIndex={todayIndex} names={names} />,
    })),
    'focus-week': sourceOf(week, (current) => ({
      status: 'ready',
      note: t('focus.note'),
      render: (props) => <FocusWeek {...props} week={current} todayIndex={todayIndex} />,
    })),
  };
}
