import type { FocusEndReason, FocusStart, FocusState } from '@deskpulse/shared/focus';
import { LIMITS } from '@deskpulse/shared/limits';

import { nextOccurrence } from './local-time.js';

const MS_PER_MINUTE = 60_000;
const MAX_SESSION_MS = LIMITS.focusSessionMinutes * MS_PER_MINUTE;

/** A focus session as stored: open until something closes it, even past `endsAtMs`. */
export interface FocusSession {
  readonly id: string;
  readonly profileId: string;
  readonly startedAtMs: number;
  readonly endsAtMs: number;
  /** Exactly what the session muted, so closing it restores the same apps. */
  readonly mutedApps: readonly string[];
}

/** A session with what is only known, or only matters, once it is over. */
export interface StoredSession extends Omit<FocusSession, 'profileId'> {
  /** `null` once the profile was deleted. */
  readonly profileId: string | null;
  /** `null` while nothing has closed it. */
  readonly endedAtMs: number | null;
  readonly endReason: FocusEndReason | null;
  /** `null` when its held alerts were not recorded per session. */
  readonly heldTotal: number | null;
}

/** True while the session runs: it is open and its end time has not come. */
export function isRunning(session: FocusSession | null, nowMs: number): session is FocusSession {
  return session !== null && nowMs < session.endsAtMs;
}

/** The public state. A session past its end is reported as over before anything closes it. */
export function toFocusState(session: FocusSession | null, nowMs: number): FocusState {
  if (!isRunning(session, nowMs)) {
    return { active: false };
  }
  return {
    active: true,
    sessionId: session.id,
    profileId: session.profileId,
    startedAt: new Date(session.startedAtMs).toISOString(),
    endsAt: new Date(session.endsAtMs).toISOString(),
  };
}

/**
 * When a focus started at `nowMs` ends: after the given minutes, or at the
 * next time the local clock shows `until`, which is tomorrow when that time
 * has already passed today.
 */
export function resolveEndsAt(request: FocusStart, nowMs: number, timeZone: string): number {
  if ('minutes' in request) {
    return nowMs + request.minutes * MS_PER_MINUTE;
  }
  return nextOccurrence(request.until, nowMs, timeZone);
}

/**
 * When a session closing at `nowMs` actually ended: now if it was stopped
 * early, or its planned end if it ran out before anything closed it.
 */
export function endedAt(session: FocusSession, nowMs: number): number {
  return Math.max(session.startedAtMs, Math.min(nowMs, session.endsAtMs));
}

/** True when a session would run longer than one may (SPEC §5 focus). */
export function exceedsCap(startedAtMs: number, endsAtMs: number): boolean {
  return endsAtMs - startedAtMs > MAX_SESSION_MS;
}

/** A session's end, `minutes` later than it is now. */
export function extendedEnd(session: FocusSession, minutes: number): number {
  return session.endsAtMs + minutes * MS_PER_MINUTE;
}

/** Why a session closing at `nowMs` ended: one that ran out completed, whatever closed it. */
export function closingReason(
  session: FocusSession,
  nowMs: number,
  cause: FocusEndReason,
): FocusEndReason {
  return nowMs >= session.endsAtMs ? 'completed' : cause;
}
