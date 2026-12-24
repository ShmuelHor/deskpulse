import { focusActiveFixture, profileFixture } from '@deskpulse/shared/fixtures/data';
import { SYSTEM_APP_IDS, USER_APP_IDS } from '@deskpulse/shared/fixtures/known-apps-catalog';
import type { KnownApp } from '@deskpulse/shared/focus';
import { LIMITS } from '@deskpulse/shared/limits';
import { describe, expect, it } from 'vitest';

import { buildMuteDirective } from '../../../src/routes/ingest/mute-directive.js';

const seen = (appId: string, firstSeenAt: string): KnownApp => ({
  appId,
  name: null,
  source: 'desktop',
  firstSeenAt,
});

/** A first sync of one app, then `ids` in a later one, so those count as new. */
const catalog = (...ids: string[]): KnownApp[] => [
  seen('first', '2026-01-01T00:00:00.000Z'),
  ...ids.map((id) => seen(id, '2026-02-01T00:00:00.000Z')),
];

describe('buildMuteDirective', () => {
  it('mutes the profile apps until the focus session ends', () => {
    const directive = buildMuteDirective(focusActiveFixture, [profileFixture], []);

    expect(directive).toEqual({
      mute: ['discord', 'slack'],
      restore: [],
      endsAt: focusActiveFixture.active ? focusActiveFixture.endsAt : undefined,
      systemApps: [],
    });
  });

  it('also mutes known apps the profile does not list when it mutes new apps', () => {
    const profile = { ...profileFixture, muteNewApps: true, exceptions: ['signal'] };

    const directive = buildMuteDirective(
      focusActiveFixture,
      [profile],
      ['gnome-shell'],
      catalog('telegram', 'slack', 'signal', 'gnome-shell'),
    );

    expect(directive.mute).toEqual(['discord', 'slack', 'telegram']);
  });

  it('ignores known apps when the profile does not mute new apps', () => {
    const profile = { ...profileFixture, muteNewApps: false };

    const directive = buildMuteDirective(focusActiveFixture, [profile], [], catalog('telegram'));

    expect(directive.mute).toEqual(['discord', 'slack']);
  });

  it('never mutes a system app or a profile exception', () => {
    const profile = { ...profileFixture, exceptions: ['discord'] };

    const directive = buildMuteDirective(focusActiveFixture, [profile], ['slack']);

    expect(directive.mute).toEqual([]);
    expect(directive.systemApps).toEqual(['slack']);
  });

  it('mutes nothing when the active profile is not found', () => {
    expect(buildMuteDirective(focusActiveFixture, [], []).mute).toEqual([]);
  });

  it('restores every app it could be holding, without an end time, when focus is off', () => {
    const directive = buildMuteDirective(
      { active: false },
      [profileFixture],
      ['gnome-shell'],
      catalog('zoom', 'slack'),
    );

    expect(directive).toEqual({
      mute: [],
      restore: ['discord', 'slack', 'first', 'zoom'],
      systemApps: ['gnome-shell'],
    });
  });

  it('restores during a session what it no longer mutes, never-muted apps included', () => {
    const profile = { ...profileFixture, exceptions: ['discord'], muteNewApps: false };
    const other = { ...profileFixture, mutedApps: ['spotify'] };

    const directive = buildMuteDirective(
      focusActiveFixture,
      [profile, { ...other, id: '00000000-0000-4000-8000-0000000000bb' }],
      ['slack'],
      catalog('zoom'),
    );

    expect(directive.mute).toEqual([]);
    expect(directive.restore).toEqual(['discord', 'slack', 'spotify', 'first', 'zoom']);
  });

  it('falls back to a passed end time when more apps need restoring than fit', () => {
    const many = Array.from({ length: LIMITS.listSize }, (_, index) => `app${index}`);
    const known = catalog(...many.slice(1));
    const profile = { ...profileFixture, mutedApps: ['extra'], muteNewApps: false };

    const off = buildMuteDirective({ active: false }, [profile], [], known);
    const on = buildMuteDirective(focusActiveFixture, [profile], [], known);

    expect(off.restore).toHaveLength(LIMITS.listSize);
    // A profile's app keeps its place however the catalog sorts.
    expect(off.restore[0]).toBe('extra');
    expect(off.endsAt).toBe(new Date(0).toISOString());
    expect(on.restore).toHaveLength(LIMITS.listSize);
    expect(on.endsAt).toBe(focusActiveFixture.endsAt);
  });

  it('never mutes built-in or listed system apps, whatever their case', () => {
    const profile = {
      ...profileFixture,
      mutedApps: [
        'slack',
        'org.gnome.Shell',
        'GNOME-Terminal',
        'Update-Manager',
        'DESKPULSE',
        'Signal',
      ],
      muteNewApps: false,
    };

    const directive = buildMuteDirective(focusActiveFixture, [profile], ['signal']);

    expect(directive.mute).toEqual(['slack']);
  });

  it('filters system apps before the cap, so they never take a slot from a real app', () => {
    const system = Array.from({ length: LIMITS.listSize }, (_, index) => `org.gnome.App${index}`);
    const profile = { ...profileFixture, mutedApps: ['slack'], muteNewApps: true };

    const directive = buildMuteDirective(
      focusActiveFixture,
      [profile],
      [],
      catalog(...system.slice(2), 'zoom'),
    );

    expect(directive.mute).toEqual(['slack', 'zoom']);
  });

  it('never puts a system app from a real dashed catalog in a directive, but still mutes Telegram', () => {
    const profile = { ...profileFixture, mutedApps: [...SYSTEM_APP_IDS], muteNewApps: true };

    const directive = buildMuteDirective(
      focusActiveFixture,
      [{ ...profile, mutedApps: [...profile.mutedApps, USER_APP_IDS[0]] }],
      [],
      catalog(...SYSTEM_APP_IDS, ...USER_APP_IDS),
    );

    expect(directive.mute).toEqual([USER_APP_IDS[0], USER_APP_IDS[1]].sort());
  });
});
