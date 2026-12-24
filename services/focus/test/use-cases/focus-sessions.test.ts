import type { Alert } from '@deskpulse/shared/alerts';
import { FocusChange, type Profile } from '@deskpulse/shared/focus';
import { LIMITS } from '@deskpulse/shared/limits';
import { describe, expect, it } from 'vitest';

import {
  extendFocus,
  readFocusState,
  startFocus,
  stopFocus,
} from '../../src/use-cases/focus-sessions.js';
import { reportKnownApps } from '../../src/use-cases/known-apps.js';
import { routeIncoming } from '../../src/use-cases/route-alerts.js';
import { createMemoryStore } from '../memory-store.js';

const MINUTE_MS = 60_000;
const FOCUS_MINUTES = 30;
const QUEUED_AT_MINUTE = 5;
const STOPPED_AT_MINUTE = 10;
const NOW = new Date('2026-11-08T10:00:00.000Z');
const ZONE = 'Asia/Jerusalem';

const deepWork: Profile = {
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'Deep work',
  mutedApps: ['slack'],
  exceptions: ['thunderbird'],
  muteNewApps: true,
};
const calls: Profile = {
  id: '00000000-0000-4000-8000-0000000000bb',
  name: 'Calls',
  mutedApps: ['spotify', 'slack'],
  exceptions: [],
  muteNewApps: false,
};

const FIRST_SYNC = '2026-01-01T00:00:00.000Z';
const LATER_SYNC = '2026-02-01T00:00:00.000Z';
// The first catalog is never "new"; only what a later sync added is.
const knownApps = [
  ['slack', FIRST_SYNC],
  ['thunderbird', FIRST_SYNC],
  ['spotify', FIRST_SYNC],
  ['org.telegram.desktop', LATER_SYNC],
].map(([appId, firstSeenAt]) => ({
  appId: appId as string,
  name: null,
  source: 'desktop' as const,
  firstSeenAt: firstSeenAt as string,
}));

function later(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * MINUTE_MS);
}

const importantAlert: Alert = {
  alertKey: 'battery-low:15',
  type: 'battery-low',
  ts: NOW.toISOString(),
  params: { percent: 14 },
};

function givenStore(): ReturnType<typeof createMemoryStore> {
  return createMemoryStore({ profiles: [deepWork, calls], knownApps });
}

describe('startFocus', () => {
  it("mutes the profile's apps and the apps new since the first sync, except exceptions", async () => {
    const store = givenStore();

    const change = await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);

    expect(FocusChange.parse(change)).toEqual({
      state: {
        active: true,
        sessionId: expect.any(String),
        profileId: deepWork.id,
        startedAt: NOW.toISOString(),
        endsAt: later(FOCUS_MINUTES).toISOString(),
      },
      commands: { mute: ['org.telegram.desktop', 'slack'], restore: [] },
    });
  });

  it('does not mute the first known-apps catalog as new apps', async () => {
    const store = createMemoryStore({ profiles: [deepWork] });
    await reportKnownApps(store, {
      items: ['org-gnome-settings', 'telegram-desktop-telegram-desktop'].map((appId) => ({
        appId,
        name: null,
        source: 'desktop' as const,
      })),
    });

    const first = await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);
    await reportKnownApps(store, {
      items: [{ appId: 'org-gnome-evolution-alarm-notify', name: null, source: 'desktop' }],
    });
    const second = await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);

    expect(first.commands.mute).toEqual(['slack']);
    // New since the first sync, but a system app: the plan still leaves it out.
    expect(second.commands.mute).toEqual(['slack']);
  });

  it('switches profiles restoring only what the new one leaves unmuted', async () => {
    const store = givenStore();
    await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);

    const change = await startFocus(store, { profileId: calls.id, until: '13:00' }, later(1), ZONE);

    expect(change.commands).toEqual({
      mute: ['slack', 'spotify'],
      restore: ['org.telegram.desktop'],
    });
    expect(change.state).toMatchObject({ profileId: calls.id, endsAt: '2026-11-08T11:00:00.000Z' });
    expect(store.state().sessions[0]).toMatchObject({
      endedAtMs: later(1).getTime(),
      endReason: 'replaced',
    });
    expect(store.state().sessions.filter((s) => s.endedAtMs === null)).toHaveLength(1);
  });

  it('answers 404 for an unknown profile, or when there is no profile at all', async () => {
    await expect(
      startFocus(
        givenStore(),
        { profileId: '00000000-0000-4000-8000-0000000000ff', minutes: 1 },
        NOW,
        ZONE,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(startFocus(createMemoryStore(), { minutes: 1 }, NOW, ZONE)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('stopFocus', () => {
  it('restores everything the session muted and keeps its held alerts', async () => {
    const store = givenStore();
    await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);
    await routeIncoming(store, { alerts: [importantAlert] }, later(QUEUED_AT_MINUTE));

    const change = await stopFocus(store, later(STOPPED_AT_MINUTE));

    expect(FocusChange.parse(change)).toEqual({
      state: { active: false },
      commands: { mute: [], restore: ['org.telegram.desktop', 'slack'] },
    });
    expect(store.state().sessions[0]).toMatchObject({ endReason: 'stopped', heldTotal: 1 });
    expect(store.state().held).toHaveLength(1);
    expect(await readFocusState(store, later(STOPPED_AT_MINUTE))).toEqual({ active: false });
  });

  it('changes nothing when no focus is open', async () => {
    const change = await stopFocus(givenStore(), NOW);

    expect(change).toEqual({
      state: { active: false },
      commands: { mute: [], restore: [] },
    });
  });
});

describe('readFocusState', () => {
  it('reports a session as over once its end time has come, before anything closes it', async () => {
    const store = givenStore();
    await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);

    expect(await readFocusState(store, later(FOCUS_MINUTES - 1))).toMatchObject({ active: true });
    expect(await readFocusState(store, later(FOCUS_MINUTES))).toEqual({ active: false });
  });
});

describe('extendFocus', () => {
  const clock = (minutes: number) => (): Date => later(minutes);

  it('moves the end of the running session and keeps what it muted', async () => {
    const store = givenStore();
    await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);

    const state = await extendFocus(store, FOCUS_MINUTES, clock(1));

    expect(state).toMatchObject({ active: true, endsAt: later(2 * FOCUS_MINUTES).toISOString() });
    expect(await readFocusState(store, later(FOCUS_MINUTES))).toMatchObject({ active: true });
    expect(store.state().sessions[0]?.mutedApps).toEqual(['org.telegram.desktop', 'slack']);
  });

  it('changes nothing with no session, or one whose end has come', async () => {
    const store = givenStore();
    expect(await extendFocus(store, 1, clock(0))).toEqual({ active: false });
    await startFocus(store, { minutes: FOCUS_MINUTES }, NOW, ZONE);
    const before = store.state();

    expect(await extendFocus(store, 1, clock(FOCUS_MINUTES))).toEqual({ active: false });
    expect(store.state()).toEqual(before);
  });

  it('allows exactly a day from the start, and refuses a minute more whole', async () => {
    const store = givenStore();
    const half = LIMITS.focusSessionMinutes / 2;
    await startFocus(store, { minutes: half }, NOW, ZONE);
    await extendFocus(store, half, clock(1));
    const before = store.state();

    await expect(extendFocus(store, 1, clock(2))).rejects.toMatchObject({ code: 'CONFLICT' });

    expect(before.sessions[0]?.endsAtMs).toBe(later(LIMITS.focusSessionMinutes).getTime());
    expect(store.state()).toEqual(before);
  });

  it('refuses an `until` that a clock change takes past a day, leaving the session open', async () => {
    const store = givenStore();
    // 00:30 in Jerusalem the night DST ends; the next 00:15 is 24 h 45 min later.
    const now = new Date('2026-10-24T21:30:00.000Z');
    await startFocus(store, { minutes: FOCUS_MINUTES }, now, ZONE);
    const before = store.state();

    await expect(startFocus(store, { until: '00:15' }, now, ZONE)).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    expect(store.state()).toEqual(before);
  });
});
