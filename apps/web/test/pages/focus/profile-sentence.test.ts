import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { bundledResources } from '../../../src/i18n/bundled.js';
import { createI18n } from '../../../src/i18n/i18n.js';
import { profileSentence } from '../../../src/pages/focus/profile-sentence.js';

const APPS = ['Slack', 'Teams', 'Discord', 'Signal'];
const OTHERS = ['Zoom', 'Meet', 'Skype'];
const KNOWN: KnownApp[] = [...APPS, ...OTHERS].map((name) => ({
  appId: name.toLowerCase(),
  name,
  source: 'desktop',
}));
/** How many apps of APPS are muted, and of OTHERS excepted, in the table. */
const MUTED_COUNTS = [...APPS.keys(), APPS.length].filter((count) => count !== APPS.length - 1);
const EXCEPTION_COUNTS = [...OTHERS.keys()].filter((count) => count < 2).concat(OTHERS.length);

const CASES = (['en', 'he'] as const).flatMap((language) =>
  MUTED_COUNTS.flatMap((muted) =>
    EXCEPTION_COUNTS.flatMap((excepted) =>
      [false, true].map((muteNewApps) => ({ language, muted, excepted, muteNewApps })),
    ),
  ),
);

function translator(language: 'he' | 'en'): TFunction<'focus'> {
  const i18n = createI18n(bundledResources, { dir: '', lang: '' } as HTMLElement);
  return i18n.getFixedT(language, 'focus');
}

function sentenceFor(language: 'he' | 'en', profile: Profile): string {
  return profileSentence(translator(language), profile, KNOWN, language).replace(
    /[\u2068\u2069]/gu,
    '',
  );
}

/** The phrases that carry each meaning, cut out of the translations. */
function phrases(language: 'he' | 'en'): { nothing: string; fresh: string[]; except: string } {
  const t = translator(language);
  return {
    nothing: t('profiles.mutesNothing'),
    fresh: [
      t('profiles.mutesNew'),
      t('profiles.mutesAppsAndNew', { apps: '|' }).split('|')[1] ?? '',
    ],
    except: t('profiles.except', { what: '', apps: '|' }).replace('|', '').trim(),
  };
}

describe('profileSentence', () => {
  it.each(CASES)(
    '$language: $muted muted, $excepted excepted, new apps $muteNewApps',
    ({ language, muted, excepted, muteNewApps }) => {
      const sentence = sentenceFor(language, {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Work',
        mutedApps: APPS.slice(0, muted).map((name) => name.toLowerCase()),
        exceptions: OTHERS.slice(0, excepted).map((name) => name.toLowerCase()),
        muteNewApps,
      });
      const words = phrases(language);

      expect(sentence.includes(words.nothing)).toBe(muted === 0 && !muteNewApps);
      expect(words.fresh.some((phrase) => sentence.includes(phrase))).toBe(muteNewApps);
      expect(sentence.includes(words.except)).toBe(muteNewApps && excepted > 0);
      expect(APPS.filter((app) => sentence.includes(app))).toEqual(APPS.slice(0, muted));
      expect(OTHERS.filter((app) => sentence.includes(app))).toEqual(
        muteNewApps ? OTHERS.slice(0, excepted) : [],
      );
    },
  );

  it('does not list an app as muted when it is also an exception', () => {
    const sentence = sentenceFor('en', {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Work',
      mutedApps: ['slack'],
      exceptions: ['slack'],
      muteNewApps: false,
    });

    expect(sentence).toBe('mutes nothing yet');
  });
});
