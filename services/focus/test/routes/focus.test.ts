import {
  FocusChange,
  FocusState,
  FocusSummary,
  HeldAlerts,
  type Profile,
} from '@deskpulse/shared/focus';
import { afterEach, describe, expect, it } from 'vitest';

import { RouteResult } from '../../src/contracts.js';
import { createMemoryStore } from '../memory-store.js';
import { createTestService, NOW, type TestService } from '../test-service.js';

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const MINUTE_MS = 60_000;
const FOCUS_MINUTES = 25;
const EXTRA = 5;
const HALF_DAY = 720;

const profile: Profile = {
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'Deep work',
  mutedApps: ['org.telegram.desktop'],
  exceptions: [],
  muteNewApps: false,
};

const important = {
  alertKey: 'thermal:x:2026-11-08',
  type: 'thermal',
  ts: NOW.toISOString(),
  params: { celsius: 95 },
} as const;

function later(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * MINUTE_MS);
}

describe('focus routes', () => {
  let subject: TestService;

  afterEach(async () => {
    await subject.service.stop();
  });

  it('starts, reports, routes during and stops a focus, each valid against the shared contract', async () => {
    subject = createTestService(createMemoryStore({ profiles: [profile] }));
    const { app } = subject.service;

    const started = await app.inject({
      method: 'POST',
      url: '/start',
      payload: { minutes: FOCUS_MINUTES },
    });
    expect(started.statusCode).toBe(HTTP_OK);
    expect(FocusChange.parse(started.json()).commands).toEqual({
      mute: ['org.telegram.desktop'],
      restore: [],
    });

    subject.setNow(later(1));
    const state = await app.inject({ method: 'GET', url: '/state' });
    expect(FocusState.parse(state.json())).toMatchObject({ active: true, profileId: profile.id });

    const routed = await app.inject({
      method: 'POST',
      url: '/route',
      payload: { alerts: [important] },
    });
    expect(RouteResult.parse(routed.json())).toEqual({
      deliver: [],
      queued: 1,
      rateLimited: 0,
    });

    subject.setNow(later(2));
    const stopped = await app.inject({ method: 'POST', url: '/stop' });
    expect(FocusChange.parse(stopped.json())).toEqual({
      state: { active: false },
      commands: { mute: [], restore: ['org.telegram.desktop'] },
    });
    const summary = await app.inject({ method: 'GET', url: '/summary' });
    expect(FocusSummary.parse(summary.json())).toMatchObject({
      endReason: 'stopped',
      heldAlerts: [{ alert: important, queuedAt: later(1).toISOString() }],
      heldAlertsTotal: 1,
    });
  });

  it('extends a running focus, lists what it holds and summarizes it once over', async () => {
    subject = createTestService(createMemoryStore({ profiles: [profile] }));
    const { app } = subject.service;
    const none = await app.inject({ method: 'GET', url: '/summary' });
    expect(none.json()).toBeNull();
    const started = await app.inject({
      method: 'POST',
      url: '/start',
      payload: { minutes: FOCUS_MINUTES },
    });
    const state = FocusChange.parse(started.json()).state;
    const id = state.active ? state.sessionId : undefined;

    const running = await app.inject({ method: 'GET', url: `/summary/${id}` });
    expect(running.statusCode).toBe(HTTP_NOT_FOUND);

    const extended = await app.inject({
      method: 'POST',
      url: '/extend',
      payload: { minutes: EXTRA },
    });
    expect(FocusState.parse(extended.json())).toMatchObject({
      endsAt: later(FOCUS_MINUTES + EXTRA).toISOString(),
    });
    await app.inject({ method: 'POST', url: '/route', payload: { alerts: [important] } });
    const held = await app.inject({ method: 'GET', url: '/held' });
    expect(HeldAlerts.parse(held.json()).items).toHaveLength(1);

    subject.setNow(later(FOCUS_MINUTES + EXTRA));
    const after = await app.inject({ method: 'GET', url: '/held' });
    expect(after.json()).toEqual({ items: [] });
    const summary = await app.inject({ method: 'GET', url: `/summary/${id}` });
    expect(FocusSummary.parse(summary.json())).toMatchObject({
      sessionId: id,
      endReason: 'completed',
      heldAlertsTotal: 1,
      longestThisWeek: true,
    });
  });

  it('answers 409 to an extension past a day, and 404 for an unknown summary', async () => {
    subject = createTestService(createMemoryStore({ profiles: [profile] }));
    const { app } = subject.service;
    await app.inject({ method: 'POST', url: '/start', payload: { minutes: HALF_DAY } });
    await app.inject({ method: 'POST', url: '/extend', payload: { minutes: HALF_DAY } });

    const over = await app.inject({ method: 'POST', url: '/extend', payload: { minutes: 1 } });
    const unknown = await app.inject({ method: 'GET', url: `/summary/${profile.id}` });

    expect(over.statusCode).toBe(HTTP_CONFLICT);
    expect(unknown.statusCode).toBe(HTTP_NOT_FOUND);
  });

  it('starts until a local clock time in the configured zone', async () => {
    subject = createTestService(createMemoryStore({ profiles: [profile] }));

    const response = await subject.service.app.inject({
      method: 'POST',
      url: '/start',
      payload: { until: '13:00' },
    });

    // 10:00 UTC is 12:00 in Jerusalem.
    expect(FocusChange.parse(response.json()).state).toMatchObject({
      endsAt: '2026-11-08T11:00:00.000Z',
    });
  });

  it('answers 404 when the profile does not exist', async () => {
    subject = createTestService();

    const response = await subject.service.app.inject({
      method: 'POST',
      url: '/start',
      payload: { minutes: 1 },
    });

    expect(response.statusCode).toBe(HTTP_NOT_FOUND);
  });

  it.each([
    ['zero minutes', { minutes: 0 }],
    ['more than 12 hours', { minutes: 721 }],
    ['both a duration and an end time', { minutes: 5, until: '13:00' }],
    ['an invalid clock time', { until: '24:00' }],
    ['a profile id that is not a uuid', { profileId: "1' OR '1'='1", minutes: 5 }],
  ])('rejects a start with %s with 400', async (_case, payload) => {
    subject = createTestService(createMemoryStore({ profiles: [profile] }));

    const response = await subject.service.app.inject({ method: 'POST', url: '/start', payload });

    expect(response.statusCode).toBe(HTTP_BAD_REQUEST);
    expect(subject.store.state().sessions).toEqual([]);
  });
});
