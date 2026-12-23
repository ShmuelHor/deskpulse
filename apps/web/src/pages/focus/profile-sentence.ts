import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import { isBuiltInNeverMuted } from '@deskpulse/shared/never-muted';
import type { TFunction } from 'i18next';

import { appNames } from './app-names.js';

/** What a profile does, in one plain sentence (without its name). */
export function profileSentence(
  t: TFunction<'focus'>,
  profile: Profile,
  knownApps: readonly KnownApp[],
  language: string,
): string {
  // An exception wins over the muted list, and a system app is never muted.
  const muted = profile.mutedApps.filter(
    (id) => !profile.exceptions.includes(id) && !isBuiltInNeverMuted(id),
  );
  const apps = appNames(muted, knownApps, language);
  if (!profile.muteNewApps) {
    // Without new apps there is nothing left for an exception to be an exception to.
    return muted.length === 0 ? t('profiles.mutesNothing') : t('profiles.mutesApps', { apps });
  }
  const what =
    muted.length === 0 ? t('profiles.mutesNew') : t('profiles.mutesAppsAndNew', { apps });
  return profile.exceptions.length === 0
    ? what
    : t('profiles.except', { what, apps: appNames(profile.exceptions, knownApps, language) });
}
