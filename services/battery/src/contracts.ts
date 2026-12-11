import { Alert } from '@deskpulse/shared/alerts';
import { AppId, TimeRangeQuery, Timestamp } from '@deskpulse/shared/common';
import { BatterySample } from '@deskpulse/shared/ingest';
import { LIMITS } from '@deskpulse/shared/limits';
import { z } from 'zod';

import { RAW_RETENTION_DAYS } from './jobs/retention.js';

/**
 * The gateway-to-battery contracts that `@deskpulse/shared` has no public
 * counterpart for. They are built only from shared schemas, so every item
 * still validates against the shared contract.
 */

/** One alert per battery alert type at most. */
const MAX_ALERTS = 3;
const MS_PER_DAY = 86_400_000;

/** `POST /samples`: the battery samples of one ingest batch, as the gateway splits them out. */
export const SampleBatch = z.strictObject({
  samples: z.array(BatterySample).min(1).max(LIMITS.ingestSamples),
});
export type SampleBatch = z.infer<typeof SampleBatch>;

/** `POST /samples` reply. `alerts` go on to focus for a decision (SPEC §3, ingest flow). */
export const SampleResult = z.strictObject({
  accepted: z.int().min(0).max(LIMITS.ingestSamples),
  /** Samples with a timestamp already stored, so dropped: a retried batch. */
  duplicates: z.int().min(0).max(LIMITS.ingestSamples),
  alerts: z.array(Alert).max(MAX_ALERTS),
});
export type SampleResult = z.infer<typeof SampleResult>;

/** One session of the gateway's timeline: only the app and its time, never the title. */
export const FocusSession = z
  .strictObject({ appId: AppId, start: Timestamp, end: Timestamp })
  .refine((s) => Date.parse(s.start) <= Date.parse(s.end), {
    message: 'start must not be after end',
  });
export type FocusSession = z.infer<typeof FocusSession>;

/**
 * `POST /power-by-app`: the range and the sessions in it, which the gateway
 * fetches from sessions (SPEC §5 battery). A body rather than a query string,
 * since a range of up to 90 days holds far more sessions than a URL can. The
 * shared range allows 92 days, but readings older than the raw retention are
 * gone, so the oldest days would come back empty: the cap is the retention.
 */
export const PowerByAppRequest = TimeRangeQuery.safeExtend({
  sessions: z.array(FocusSession).max(LIMITS.exportSessions),
}).refine((r) => Date.parse(r.to) - Date.parse(r.from) <= RAW_RETENTION_DAYS * MS_PER_DAY, {
  message: `the range is at most ${RAW_RETENTION_DAYS} days`,
});
export type PowerByAppRequest = z.infer<typeof PowerByAppRequest>;
