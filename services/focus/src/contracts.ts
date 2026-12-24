import { Alert } from '@deskpulse/shared/alerts';
import { LIMITS } from '@deskpulse/shared/limits';
import { z } from 'zod';

/**
 * The gateway-to-focus contracts that `@deskpulse/shared` has no public
 * counterpart for. They are built only from shared schemas, so every item
 * still validates against the shared contract.
 */

/** `POST /route`: the alerts the gateway collected from one ingest batch. May be empty. */
export const RouteRequest = z.strictObject({
  alerts: z.array(Alert).max(LIMITS.listSize),
});
export type RouteRequest = z.infer<typeof RouteRequest>;

/** `POST /route` reply (SPEC §3 ingest flow: deliver now or queue). */
export const RouteResult = z.strictObject({
  /** Alerts to notify now. */
  deliver: z.array(Alert).max(LIMITS.listSize),
  queued: z.int().min(0).max(LIMITS.listSize),
  /** Alerts dropped because their `alertKey` already went out in the last 10 min. */
  rateLimited: z.int().min(0).max(LIMITS.listSize),
});
export type RouteResult = z.infer<typeof RouteResult>;
