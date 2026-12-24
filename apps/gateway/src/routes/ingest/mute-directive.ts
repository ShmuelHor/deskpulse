import type { AppId } from '@deskpulse/shared/common';
import type { FocusState, KnownApp, MuteDirective, Profile } from '@deskpulse/shared/focus';
import { appsFirstSeenAfterFirstSync } from '@deskpulse/shared/known-apps';
import { LIMITS } from '@deskpulse/shared/limits';

import { isNeverMuted } from '../../core/never-muted.js';

/**
 * An end time long gone. It makes the muter restore everything it holds, but it
 * also rewrites its state file each time, so it is only the fallback.
 */
const LONG_ENDED = new Date(0).toISOString();

function appsToMute(
  state: FocusState,
  profiles: readonly Profile[],
  systemApps: readonly AppId[],
  known: readonly KnownApp[],
): AppId[] {
  if (!state.active) {
    return [];
  }
  const profile = profiles.find((candidate) => candidate.id === state.profileId);
  const exceptions = new Set<string>(profile?.exceptions ?? []);
  const candidates = [
    ...(profile?.mutedApps ?? []),
    ...(profile?.muteNewApps === true ? appsFirstSeenAfterFirstSync(known) : []),
  ];
  return (
    [...new Set(candidates)]
      // Before the cap, so a system app never takes the place of a real one.
      .filter((app) => !exceptions.has(app) && !isNeverMuted(app, systemApps))
      .sort()
      .slice(0, LIMITS.listSize)
  );
}

/**
 * What the agent's muter should hold right now. While a focus session is
 * active the profile's muted apps are muted, and a profile's exceptions and
 * apps on the system list keep notifying. With `muteNewApps`, the new apps are
 * muted too: those first seen after the first known-apps sync, never the first
 * catalog, as in the focus service's mute plan.
 *
 * The muter unmutes only what it is told to restore, or everything once an end
 * time has passed. So the reply names every app it could be holding that should
 * not be muted now: all known apps and all the profiles' apps. It restores only
 * those it muted itself, each to its earlier value, and writes nothing for the
 * rest.
 */
export function buildMuteDirective(
  state: FocusState,
  profiles: readonly Profile[],
  systemApps: readonly AppId[],
  known: readonly KnownApp[] = [],
): MuteDirective {
  const mute = appsToMute(state, profiles, systemApps, known);
  const kept = new Set(mute);
  // The profiles' apps go first: they are the likeliest to be muted, so the cut spares them.
  const restore = [
    ...new Set([
      ...profiles.flatMap((profile) => profile.mutedApps).sort(),
      ...known.map((app) => app.appId).sort(),
    ]),
  ].filter((app) => !kept.has(app));
  const directive = {
    mute,
    restore: restore.slice(0, LIMITS.listSize),
    systemApps: [...systemApps],
  };
  if (state.active) {
    // What did not fit is restored once the session is over.
    return { ...directive, endsAt: state.endsAt };
  }
  return restore.length > LIMITS.listSize ? { ...directive, endsAt: LONG_ENDED } : directive;
}
