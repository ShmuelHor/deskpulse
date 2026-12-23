import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import type { TFunction } from 'i18next';

import { appNames } from './app-names.js';

/** What a profile does, in one plain sentence (without its name). */
export function profileSentence(
  t: TFunction<'focus'>,
  profile: Profile,
  knownApps: readonly KnownApp[],
  language: string,
): string {
  const apps = appNames(profile.mutedApps, knownApps, language);
  const except = appNames(profile.exceptions, knownApps, language);
  let what: string;
  if (profile.mutedApps.length === 0) {
    what = t(profile.muteNewApps ? 'profiles.mutesNew' : 'profiles.mutesNothing');
  } else {
    what = t(profile.muteNewApps ? 'profiles.mutesAppsAndNew' : 'profiles.mutesApps', { apps });
  }
  return profile.exceptions.length === 0 ? what : t('profiles.except', { what, apps: except });
}
