import type { Alert } from '@deskpulse/shared/alerts';
import type { Sample } from '@deskpulse/shared/ingest';

import { anonymousSample } from './anonymous-sample.js';

/** A time tracking was paused, in epoch ms. `toMs` is `null` while it still is. */
export interface Pause {
  readonly fromMs: number;
  readonly toMs: number | null;
}

/**
 * How long before its `ts` each kind of sample measured (SPEC §4.1), with the agent's tick as
 * slack: pressure is a 10 s average, thermal reports throttling since the last reading 30 s ago,
 * and process rates cover the time since the last snapshot, up to 5 min.
 */
const MEASURED_MS: Readonly<Record<Sample['kind'], number>> = {
  window: 0,
  battery: 0,
  pressure: 10_000,
  thermal: 35_000,
  processes: 305_000,
};

function overlaps(pauses: readonly Pause[], fromMs: number, toMs: number): boolean {
  return pauses.some(
    (pause) => toMs >= pause.fromMs && (pause.toMs === null || fromMs <= pause.toMs),
  );
}

/**
 * The batch without what was measured during a pause, however late it arrives. A window sample
 * from a pause becomes an anonymous one, so the app before it is not counted across the pause.
 */
export function withoutPausedSamples(
  samples: readonly Sample[],
  pauses: readonly Pause[],
): Sample[] {
  return samples.flatMap((sample): Sample[] => {
    const tsMs = Date.parse(sample.ts);
    if (!overlaps(pauses, tsMs - MEASURED_MS[sample.kind], tsMs)) {
      return [sample];
    }
    return sample.kind === 'window' ? [anonymousSample(sample)] : [];
  });
}

/** A service can still raise an alert dated inside a pause from what it stored before. */
export function withoutPausedAlerts(alerts: readonly Alert[], pauses: readonly Pause[]): Alert[] {
  return alerts.filter((alert) => {
    const tsMs = Date.parse(alert.ts);
    return !overlaps(pauses, tsMs, tsMs);
  });
}
