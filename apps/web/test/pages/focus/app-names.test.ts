import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import { describe, expect, it } from 'vitest';

import { appNames, isolated, mutedByProfile } from '../../../src/pages/focus/app-names.js';

const FIRST_SYNC = '2026-11-01T00:00:00.000Z';
const LATER = '2026-11-02T00:00:00.000Z';

const KNOWN: KnownApp[] = [
  { appId: 'slack', name: 'Slack', source: 'desktop', firstSeenAt: FIRST_SYNC },
  { appId: 'fresh', name: null, source: 'desktop', firstSeenAt: LATER },
  { appId: 'gnome-shell', name: 'Shell', source: 'desktop', firstSeenAt: LATER },
];

const PROFILE: Profile = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Work',
  mutedApps: ['slack'],
  exceptions: [],
  muteNewApps: true,
};

describe('mutedByProfile', () => {
  it('adds apps installed later, but never a system app', () => {
    expect(mutedByProfile(PROFILE, KNOWN)).toEqual(['slack', 'fresh']);
  });

  it('leaves out exceptions, and new apps when the profile does not mute them', () => {
    const profile = { ...PROFILE, exceptions: ['slack'], muteNewApps: false };

    expect(mutedByProfile(profile, KNOWN)).toEqual([]);
  });
});

describe('appNames', () => {
  it('joins display names, falling back to the id of an unnamed app', () => {
    expect(appNames(['slack', 'fresh'], KNOWN, 'en')).toBe(
      '\u2068Slack\u2069 and \u2068fresh\u2069',
    );
  });
});

describe('isolated', () => {
  it('does not let a name close its own fence', () => {
    expect(isolated('a\u2069\u202Eb')).toBe('\u2068a\u202Eb\u2069');
  });
});
