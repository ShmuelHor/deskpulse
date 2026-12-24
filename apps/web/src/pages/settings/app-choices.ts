import type { KnownApp } from '@deskpulse/shared/focus';

import type { AppChoice } from './app-picker.js';

/**
 * The apps to choose from: the known ones, plus any already on the list that is not among
 * them, so it can still be taken off. Sorted by name in the user's language.
 */
export function appChoices(
  known: readonly KnownApp[],
  listed: readonly string[],
  language: string,
): AppChoice[] {
  const names = new Map(known.map((app) => [app.appId, app.name ?? app.appId]));
  for (const appId of listed) {
    if (!names.has(appId)) {
      names.set(appId, appId);
    }
  }
  const collator = new Intl.Collator(language);
  return [...names]
    .map(([appId, name]) => ({ appId, name }))
    .sort((a, b) => collator.compare(a.name, b.name));
}
