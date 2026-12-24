import type { QueuedAlert } from '@deskpulse/shared/alerts';
import type { FocusEndReason, FocusSummary } from '@deskpulse/shared/focus';

import type { StoredSession } from './focus-session.js';

const MS_PER_SECOND = 1_000;

/** Closed, or past its end and only waiting for something to close it. */
export function isFinished(session: StoredSession, nowMs: number): boolean {
  return session.endedAtMs !== null || session.endsAtMs <= nowMs;
}

/** When a finished session really ended. */
export function finishedAt(session: StoredSession): number {
  return session.endedAtMs ?? session.endsAtMs;
}

/** A session closed before reasons were stored ran out or was stopped. */
function endReasonOf(session: StoredSession): FocusEndReason {
  return session.endReason ?? (finishedAt(session) < session.endsAtMs ? 'stopped' : 'completed');
}

/**
 * Whether the alerts this session held are all kept with it. A session an older
 * version closed has no reason stored: its alerts went to the old queue.
 */
function heldTotalOf(session: StoredSession): number | null {
  return session.endedAtMs !== null && session.endReason === null ? null : session.heldTotal;
}

export interface SummaryInput {
  readonly session: StoredSession;
  /** The newest held alerts the session lists, oldest first. */
  readonly held: readonly QueuedAlert[];
  readonly longestThisWeek: boolean;
}

/** The summary of a finished session (SPEC §5 focus). */
export function summarize({ session, held, longestThisWeek }: SummaryInput): FocusSummary {
  const endedAtMs = finishedAt(session);
  const total = heldTotalOf(session);
  return {
    sessionId: session.id,
    profileId: session.profileId,
    startedAt: new Date(session.startedAtMs).toISOString(),
    endedAt: new Date(endedAtMs).toISOString(),
    durationSeconds: Math.floor((endedAtMs - session.startedAtMs) / MS_PER_SECOND),
    endReason: endReasonOf(session),
    heldAlerts: total === null ? null : [...held],
    heldAlertsTotal: total === null ? null : Math.max(total, held.length),
    longestThisWeek,
  };
}
