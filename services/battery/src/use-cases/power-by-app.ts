import type { AppPower } from '@deskpulse/shared/battery';
import { LIMITS } from '@deskpulse/shared/limits';

import type { PowerByAppRequest } from '../contracts.js';
import { attributePower } from '../domain/power-by-app.js';
import { RAW_RETENTION_DAYS } from '../jobs/retention.js';
import type { BatteryStore } from './store.js';

/** Twice the agent's one sample a minute over the longest range, so a backlog still fits. */
const READINGS_PER_MINUTE = 2;
const MS_PER_DAY = 86_400_000;
const MAX_RANGE_READINGS = RAW_RETENTION_DAYS * LIMITS.minutesPerDay * READINGS_PER_MINUTE;

/**
 * Each app's average draw while in focus, over the gateway's session timeline.
 * The start moves up to the raw retention before `to`: older readings are gone,
 * and a 90-day view across a DST change is an hour longer than that.
 */
export function powerByApp(store: BatteryStore, request: PowerByAppRequest): Promise<AppPower[]> {
  const toMs = Date.parse(request.to);
  const oldestMs = toMs - RAW_RETENTION_DAYS * MS_PER_DAY;
  const range = { fromMs: Math.max(Date.parse(request.from), oldestMs), toMs };
  const spans = request.sessions.map((session) => ({
    appId: session.appId,
    startMs: Date.parse(session.start),
    endMs: Date.parse(session.end),
  }));
  return store.transaction(async (tx) => {
    const readings = await tx.readingsBetween(range.fromMs, range.toMs, MAX_RANGE_READINGS);
    return attributePower(range, spans, readings);
  });
}
