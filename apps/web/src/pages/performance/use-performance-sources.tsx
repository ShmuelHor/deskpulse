import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import { useQuery } from '@tanstack/react-query';

import type { GatewayClient } from '../../api/gateway.js';
import { isOn } from '../../widgets/widget-registry.js';
import type { WidgetSource, WidgetSources } from '../../widgets/widget-types.js';
import { appNamesFrom } from './app-names.js';
import { BatteryDetailWidget } from './battery-detail-widget.js';
import { dayRangeOf } from './day-range.js';
import { HeatMemoryWidget } from './heat-memory-widget.js';
import { topConsumers } from './power-use.js';
import {
  appsQuery,
  batteryNowQuery,
  batteryTrendQuery,
  powerByAppQuery,
  timelineQuery,
  weekIncidentsQuery,
} from './queries.js';
import { readOf } from './read.js';
import { heatAndMemoryOf, slowdownsIn } from './slowdowns.js';
import { SlowdownsWidget } from './slowdowns-widget.js';

const DRAINS_SHOWN = 2;
const LOADING: WidgetSource = { status: 'loading' };
const NO_BATTERY: ReadonlySet<WidgetId> = new Set<WidgetId>(['battery-detail']);
const EVERY_WIDGET: ReadonlySet<WidgetId> = new Set();

export interface PerformanceWidgets {
  /** `power` has no source: no route serves the profile or the charge limit before T77. */
  readonly sources: WidgetSources;
  readonly unavailable: ReadonlySet<WidgetId>;
}

/** Reads the system and battery data and turns it into the page's widgets. */
export function usePerformanceSources(client: GatewayClient, now: Date): PerformanceWidgets {
  const day = dayRangeOf(now);
  const timeline = useQuery(timelineQuery(client, day));
  const week = useQuery(weekIncidentsQuery(client, day));
  const battery = useQuery(batteryNowQuery(client));
  const trend = useQuery(batteryTrendQuery(client));
  const power = useQuery(powerByAppQuery(client, day));
  const apps = useQuery(appsQuery(client));
  const names = appNamesFrom(apps.data?.items ?? []);
  // An open slowdown is only known to have lasted until the last reading.
  const lastReading = timeline.data?.points.at(-1)?.ts;
  const nowMs = lastReading === undefined ? now.getTime() : Date.parse(lastReading);

  const system = (ready: () => WidgetSource): WidgetSource => {
    if (timeline.data !== undefined) {
      return ready();
    }
    return timeline.isError
      ? { status: 'error', onRetry: (): void => void timeline.refetch() }
      : LOADING;
  };

  const slowdowns = system(() => {
    const window = { startMs: day.startMs, endMs: day.endMs, nowMs };
    const first = timeline.data?.points[0];
    const data = {
      day,
      names,
      today: slowdownsIn(timeline.data?.incidents ?? [], window),
      week: readOf(week, ({ items }) =>
        slowdownsIn(items, { ...window, startMs: day.weekStartMs }),
      ),
      watchedSinceMs: first === undefined ? undefined : Date.parse(first.ts),
    };
    return {
      status: 'ready',
      render: ({ options, size }) => (
        <SlowdownsWidget {...data} compact={isOn(options, 'compact')} size={size} />
      ),
    };
  });

  const heatMemory = system(() => {
    const data = {
      names,
      heat: heatAndMemoryOf(timeline.data?.incidents ?? [], {
        startMs: day.startMs,
        endMs: day.endMs,
        nowMs,
      }),
      watched: (timeline.data?.points.length ?? 0) > 0,
    };
    return {
      status: 'ready',
      render: ({ options }) => <HeatMemoryWidget {...data} compact={isOn(options, 'compact')} />,
    };
  });

  const batterySource = (): WidgetSource => {
    const current = battery.data;
    if (current === undefined || current === null) {
      return battery.isError
        ? { status: 'error', onRetry: (): void => void battery.refetch() }
        : LOADING;
    }
    const data = {
      now: current,
      cycles: readOf(trend, ({ items }) => items.at(-1)?.cycles),
      drains: readOf(power, ({ items }) =>
        topConsumers(items, DRAINS_SHOWN).map(({ appId }) => names.ofAppId(appId)),
      ),
    };
    return {
      status: 'ready',
      render: ({ options }) => <BatteryDetailWidget {...data} compact={isOn(options, 'compact')} />,
    };
  };

  return {
    sources: {
      'slowdowns-today': slowdowns,
      'heat-memory': heatMemory,
      'battery-detail': batterySource(),
    },
    unavailable: battery.data === null ? NO_BATTERY : EVERY_WIDGET,
  };
}
