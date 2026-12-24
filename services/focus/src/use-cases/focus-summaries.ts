import { NotFoundError } from '@deskpulse/service-kit/errors';
import type { QueuedAlert } from '@deskpulse/shared/alerts';
import type { FocusSummary } from '@deskpulse/shared/focus';
import { LIMITS } from '@deskpulse/shared/limits';

import { isRunning, type StoredSession } from '../domain/focus-session.js';
import { weekOf } from '../domain/local-time.js';
import { finishedAt, isFinished, summarize } from '../domain/summary.js';
import type { FocusStore, FocusTransaction } from './store.js';

async function summaryOf(
  tx: FocusTransaction,
  session: StoredSession,
  nowMs: number,
  timeZone: string,
): Promise<FocusSummary> {
  const endedAtMs = finishedAt(session);
  const longer = await tx.ranLonger({
    ...weekOf(endedAtMs, timeZone),
    nowMs,
    durationMs: endedAtMs - session.startedAtMs,
  });
  const held = await tx.listHeld(session.id, LIMITS.listSize);
  return summarize({ session, held, longestThisWeek: !longer });
}

/** A finished session's summary. A running or unknown one has none (404). */
export function readSummary(
  store: FocusStore,
  id: string,
  now: Date,
  timeZone: string,
): Promise<FocusSummary> {
  const nowMs = now.getTime();
  return store.transaction(async (tx) => {
    const session = await tx.findSession(id);
    if (session === null || !isFinished(session, nowMs)) {
      throw new NotFoundError('No finished focus session has this id');
    }
    return summaryOf(tx, session, nowMs, timeZone);
  });
}

/** The summary of the session that finished last, or `null` before there is one. */
export function readLastSummary(
  store: FocusStore,
  now: Date,
  timeZone: string,
): Promise<FocusSummary | null> {
  const nowMs = now.getTime();
  return store.transaction(async (tx) => {
    const session = await tx.lastFinishedSession(nowMs);
    return session === null ? null : summaryOf(tx, session, nowMs, timeZone);
  });
}

/** What the running session holds back; nothing once its end has come. */
export function readHeld(store: FocusStore, now: Date): Promise<QueuedAlert[]> {
  return store.transaction(async (tx) => {
    const session = await tx.openSession();
    return isRunning(session, now.getTime()) ? tx.listHeld(session.id, LIMITS.listSize) : [];
  });
}

/**
 * The deprecated queue the released web reads: it also answers for a session that
 * ran out and is not closed yet, which is when that web asks for its end summary.
 */
export function listQueue(store: FocusStore): Promise<QueuedAlert[]> {
  return store.transaction(async (tx) => {
    const session = await tx.openSession();
    return session === null ? [] : tx.listHeld(session.id, LIMITS.listSize);
  });
}
