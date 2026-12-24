import { ConflictError, NotFoundError } from '@deskpulse/service-kit/errors';
import type {
  FocusChange,
  FocusEndReason,
  FocusStart,
  FocusState,
  Profile,
} from '@deskpulse/shared/focus';
import { appsFirstSeenAfterFirstSync } from '@deskpulse/shared/known-apps';
import { LIMITS } from '@deskpulse/shared/limits';

import {
  closingReason,
  endedAt,
  exceedsCap,
  extendedEnd,
  type FocusSession,
  isRunning,
  resolveEndsAt,
  toFocusState,
} from '../domain/focus-session.js';
import { appsToMute, switchMutes } from '../domain/mute-plan.js';
import type { FocusStore, FocusTransaction } from './store.js';

/** Closes a session. What it held back stays with it, for its summary. */
export async function closeSession(
  tx: FocusTransaction,
  session: FocusSession,
  nowMs: number,
  cause: FocusEndReason,
): Promise<void> {
  await tx.endSession(session.id, endedAt(session, nowMs), closingReason(session, nowMs, cause));
}

function refuseBeyondCap(startedAtMs: number, endsAtMs: number): void {
  if (exceedsCap(startedAtMs, endsAtMs)) {
    throw new ConflictError('A focus session cannot run longer than a day');
  }
}

async function resolveProfile(
  tx: FocusTransaction,
  profileId: string | undefined,
): Promise<Profile> {
  const profile =
    profileId === undefined ? await tx.defaultProfile() : await tx.getProfile(profileId);
  if (profile === null) {
    throw new NotFoundError('Profile not found');
  }
  return profile;
}

export function readFocusState(store: FocusStore, now: Date): Promise<FocusState> {
  return store.transaction(async (tx) => toFocusState(await tx.openSession(), now.getTime()));
}

/**
 * Starts a manual focus. A session already open is closed first, and only
 * the apps the new profile no longer mutes are restored, so switching
 * profiles never unmutes an app both of them mute.
 */
export function startFocus(
  store: FocusStore,
  request: FocusStart,
  now: Date,
  timeZone: string,
): Promise<FocusChange> {
  const nowMs = now.getTime();
  return store.transaction(async (tx) => {
    await tx.lock();
    const profile = await resolveProfile(tx, request.profileId);
    const knownApps = await tx.listKnownApps(LIMITS.listSize);
    const muted = appsToMute(profile, appsFirstSeenAfterFirstSync(knownApps));
    const endsAtMs = resolveEndsAt(request, nowMs, timeZone);
    // Only `until` across a clock change can get here; refused whole, like an extension.
    refuseBeyondCap(nowMs, endsAtMs);
    const previous = await tx.openSession();
    if (previous !== null) {
      await closeSession(tx, previous, nowMs, 'replaced');
    }
    const session = await tx.startSession({
      profileId: profile.id,
      startedAtMs: nowMs,
      endsAtMs,
      mutedApps: muted,
    });
    return {
      state: toFocusState(session, nowMs),
      commands: switchMutes(previous?.mutedApps ?? [], muted),
    };
  });
}

/** Stops the open session, restoring everything it muted. Stopping with none open changes nothing. */
export function stopFocus(store: FocusStore, now: Date): Promise<FocusChange> {
  const nowMs = now.getTime();
  return store.transaction(async (tx) => {
    await tx.lock();
    const session = await tx.openSession();
    if (session === null) {
      return { state: { active: false }, commands: { mute: [], restore: [] } };
    }
    await closeSession(tx, session, nowMs, 'stopped');
    return { state: { active: false }, commands: switchMutes(session.mutedApps, []) };
  });
}

/**
 * Moves the running session's end later. The clock is read only once the lock is
 * held: a request that waited past the end must find the session over, not revive it.
 */
export function extendFocus(
  store: FocusStore,
  minutes: number,
  clock: () => Date,
): Promise<FocusState> {
  return store.transaction(async (tx) => {
    await tx.lock();
    const nowMs = clock().getTime();
    const session = await tx.openSession();
    if (!isRunning(session, nowMs)) {
      return { active: false };
    }
    const endsAtMs = extendedEnd(session, minutes);
    refuseBeyondCap(session.startedAtMs, endsAtMs);
    await tx.setSessionEnd(session.id, endsAtMs);
    return toFocusState({ ...session, endsAtMs }, nowMs);
  });
}
