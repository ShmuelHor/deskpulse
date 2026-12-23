import type { QueuedAlert } from '@deskpulse/shared/alerts';

/** One alert's identity: the same key can be raised again later. */
export function alertId({ alert }: QueuedAlert): string {
  return `${alert.alertKey}:${alert.ts}`;
}

/** Both lists without duplicates. */
export function mergeAlerts(
  first: readonly QueuedAlert[],
  second: readonly QueuedAlert[],
): QueuedAlert[] {
  return [...new Map([...first, ...second].map((item) => [alertId(item), item])).values()];
}
