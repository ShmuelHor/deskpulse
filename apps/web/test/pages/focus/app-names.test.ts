import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import { describe, expect, it } from 'vitest';

import { appNames, mutedByProfile } from '../../../src/pages/focus/app-names.js';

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
    expect(appNames(['slack', 'fresh'], KNOWN, 'en')).toBe('Slack and fresh');
  });
});
