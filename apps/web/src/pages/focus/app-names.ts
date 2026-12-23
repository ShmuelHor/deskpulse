import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import { appsFirstSeenAfterFirstSync } from '@deskpulse/shared/known-apps';
import { isBuiltInNeverMuted } from '@deskpulse/shared/never-muted';

import { appLabel } from './profile-form.js';

const ISOLATE_CONTROLS = /[\u2066-\u2069]/gu;

/**
 * A name made up by the user or the desktop, fenced off so its direction (or a hidden
 * override character) cannot reorder the sentence around it.
 */
export function isolated(name: string): string {
  return `\u2068${name.replace(ISOLATE_CONTROLS, '')}\u2069`;
}

/** The display names of the apps, as a sentence part: "Telegram and Slack". Untrusted text. */
export function appNames(
  appIds: readonly string[],
  knownApps: readonly KnownApp[],
  language: string,
): string {
  return new Intl.ListFormat(language).format(
    appIds.map((id) => isolated(appLabel(knownApps, id))),
  );
}

/**
 * The apps a session with this profile mutes, by the rule the focus service applies:
 * new apps when asked for, never an exception or a system app.
 */
export function mutedByProfile(profile: Profile, knownApps: readonly KnownApp[]): string[] {
  const fresh = profile.muteNewApps ? appsFirstSeenAfterFirstSync(knownApps) : [];
  return [...new Set([...profile.mutedApps, ...fresh])].filter(
    (id) => !profile.exceptions.includes(id) && !isBuiltInNeverMuted(id),
  );
}
