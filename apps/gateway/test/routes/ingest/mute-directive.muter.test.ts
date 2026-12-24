import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { profileFixture } from '@deskpulse/shared/fixtures/data';
import type { FocusState, KnownApp, MuteDirective, Profile } from '@deskpulse/shared/focus';
import { LIMITS } from '@deskpulse/shared/limits';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMuter, MUTE_STATE_FILE } from '../../../../agent/src/actuators/muter/actuator.js';
import type { RunFile } from '../../../../agent/src/actuators/muter/adapters/gsettings.js';
import { MuteRequest } from '../../../../agent/src/actuators/muter/domain/mute-request.js';
import { buildMuteDirective } from '../../../src/routes/ingest/mute-directive.js';

const START = new Date('2026-11-10T10:00:00.000Z');
const MINUTE_MS = 60_000;
const SESSION_MINUTES = 10;
const PLANNED_END = new Date(START.getTime() + SESSION_MINUTES * MINUTE_MS).toISOString();
const LATE_END = new Date(START.getTime() + 2 * SESSION_MINUTES * MINUTE_MS).toISOString();

const deepWork: Profile = {
  ...profileFixture,
  mutedApps: ['discord', 'slack'],
  exceptions: [],
  muteNewApps: false,
};
const calls: Profile = {
  ...deepWork,
  id: '00000000-0000-4000-8000-0000000000bb',
  mutedApps: ['slack', 'spotify'],
};
const known: KnownApp[] = ['discord', 'slack', 'spotify', 'zoom'].map((appId) => ({
  appId,
  name: null,
  source: 'desktop',
}));

const running = (profile: Profile, endsAt = PLANNED_END): FocusState => ({
  active: true,
  profileId: profile.id,
  startedAt: START.toISOString(),
  endsAt,
});
const OFF: FocusState = { active: false };

/** The gateway's directives run by the agent's real muter, over a fake `gsettings`. */
describe('mute directives on the muter', () => {
  let stateDir: string;
  let values: Map<string, string>;
  let writes: string[];
  let muter: ReturnType<typeof createMuter>;
  const context = { logger: pino({ level: 'silent' }), sessionBus: undefined as never };

  const schema = (appId: string): string =>
    `org.gnome.desktop.notifications.application:/org/gnome/desktop/notifications/application/${appId}/`;

  const run: RunFile = async (_file, [verb, path = '', , value = '']) => {
    if (verb === 'get') {
      return `${values.get(path) ?? 'true'}\n`;
    }
    writes.push(path);
    values.set(path, value);
    return '';
  };

  /** What `show-banners` is for each app now; `true` is the desktop's default. */
  const banners = (): Record<string, string> =>
    Object.fromEntries(
      known.map(({ appId }) => [appId, values.get(schema(appId)) ?? 'true'] as const),
    );

  const send = async (
    state: FocusState,
    profiles: readonly Profile[] = [deepWork, calls],
    catalog: readonly KnownApp[] = known,
  ): Promise<MuteDirective> => {
    const directive = buildMuteDirective(state, profiles, [], catalog);
    await muter.run(MuteRequest.parse(directive), context);
    return directive;
  };

  /** An atomic write replaces the file, so an unchanged inode means no write. */
  const stateFileInode = async (): Promise<number> => {
    const found = await stat(join(stateDir, MUTE_STATE_FILE)).catch(() => null);
    return found?.ino ?? 0;
  };

  beforeEach(async () => {
    vi.useFakeTimers({ now: START });
    stateDir = await mkdtemp(join(tmpdir(), 'deskpulse-directive-'));
    values = new Map();
    writes = [];
    muter = createMuter({ stateDir, run });
  });

  afterEach(async () => {
    await muter.stop?.();
    vi.useRealTimers();
    await rm(stateDir, { recursive: true, force: true });
  });

  it('restores on the first reply after an early stop, keeping what the user had silenced', async () => {
    values.set(schema('discord'), 'false');
    values.set(schema('zoom'), 'false');
    await send(running(deepWork));
    expect(banners()).toMatchObject({ discord: 'false', slack: 'false' });

    await send(OFF);

    expect(banners()).toEqual({ discord: 'false', slack: 'true', spotify: 'true', zoom: 'false' });
  });

  it('restores what a switch of profile no longer mutes, without unmuting the rest', async () => {
    await send(running(deepWork));
    writes = [];

    // Stop and start again between two sends: the agent sees only the new session.
    await send(running(calls, LATE_END));

    expect(banners()).toMatchObject({ discord: 'true', slack: 'false', spotify: 'false' });
    expect(values.get(schema('slack'))).toBe('false');
  });

  it('restores an app removed from the profile while it was muted', async () => {
    await send(running(deepWork));

    await send(running(deepWork), [{ ...deepWork, mutedApps: ['slack'] }]);

    expect(banners()).toMatchObject({ discord: 'true', slack: 'false' });
  });

  it('mutes again when an extension arrives after the old end', async () => {
    await send(running(deepWork));
    await vi.advanceTimersByTimeAsync(SESSION_MINUTES * MINUTE_MS + 1);
    await vi.waitFor(() => expect(banners()).toMatchObject({ slack: 'true' }));

    await send(running(deepWork, LATE_END));

    expect(banners()).toMatchObject({ discord: 'false', slack: 'false' });
  });

  it('does nothing for a session stopped before the agent heard of it', async () => {
    await send(OFF);

    expect(writes).toEqual([]);
    expect(await stateFileInode()).toBe(0);
  });

  it('writes neither settings nor its state file while nothing changes with focus off', async () => {
    await send(running(deepWork));
    await send(OFF);
    writes = [];
    const before = await stateFileInode();

    await send(OFF);
    await send(OFF);

    expect(writes).toEqual([]);
    expect(await stateFileInode()).toBe(before);
  });

  it('restores everything when the list to restore is longer than the limit', async () => {
    await send(running(deepWork));
    const many: KnownApp[] = Array.from({ length: LIMITS.listSize }, (_, index) => ({
      appId: `a${index}`,
      name: null,
      source: 'desktop',
    }));

    // Gone from the profile and the catalog, so only the passed end time can reach them.
    const directive = await send(OFF, [{ ...deepWork, mutedApps: ['extra'] }], many);

    expect(directive.restore).not.toContain('slack');
    expect(banners()).toMatchObject({ discord: 'true', slack: 'true' });
  });
});
