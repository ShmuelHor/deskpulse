import { describe, expect, it } from 'vitest';
import { focusSummaryFixture } from '../src/fixtures/data.js';
import {
  AlertQueue,
  FocusChange,
  FocusEndReason,
  FocusExtend,
  FocusStart,
  FocusState,
  FocusSummary,
  HeldAlerts,
  KnownAppList,
  KnownAppsResult,
  Profile,
  ProfileInput,
} from '../src/focus.js';
import { LIMITS } from '../src/limits.js';

const id = '0b7f8c3e-2c55-4b8e-9f3e-1d2a3b4c5d6e';
const profile = {
  name: 'Deep work',
  mutedApps: ['slack'],
  exceptions: ['org.gnome.Calendar'],
  muteNewApps: true,
};
const A_FRACTION = 1 + Number.EPSILON;
const active = {
  active: true,
  profileId: id,
  startedAt: '2026-11-08T10:00:00Z',
  endsAt: '2026-11-08T11:00:00Z',
};

describe('focus', () => {
  it('accepts profiles, states, starts, changes, queues and known apps', () => {
    expect(ProfileInput.safeParse(profile).success).toBe(true);
    expect(Profile.safeParse({ id, ...profile }).success).toBe(true);
    expect(FocusState.safeParse({ active: false }).success).toBe(true);
    expect(FocusState.safeParse(active).success).toBe(true);
    expect(FocusStart.safeParse({ minutes: 25 }).success).toBe(true);
    expect(FocusStart.safeParse({ profileId: id, until: '17:30' }).success).toBe(true);
    expect(
      FocusChange.safeParse({ state: active, commands: { mute: ['slack'], restore: [] } }).success,
    ).toBe(true);
    expect(AlertQueue.safeParse({ items: [] }).success).toBe(true);
    expect(
      KnownAppList.safeParse({ items: [{ appId: 'slack', name: 'Slack', source: 'desktop' }] })
        .success,
    ).toBe(true);
    expect(KnownAppsResult.safeParse({ added: 1 }).success).toBe(true);
  });

  it('rejects invalid starts and states', () => {
    expect(FocusStart.safeParse({}).success).toBe(false);
    expect(FocusStart.safeParse({ minutes: 25, until: '17:30' }).success).toBe(false);
    expect(FocusStart.safeParse({ minutes: 721 }).success).toBe(false);
    expect(FocusStart.safeParse({ until: '5pm' }).success).toBe(false);
    expect(FocusState.safeParse({ active: true }).success).toBe(false);
    expect(FocusState.safeParse({ active: false, profileId: id }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...profile, mutedApps: ['bad app'] }).success).toBe(false);
    expect(FocusState.safeParse({ ...active, source: 'manual' }).success).toBe(false);
  });

  it('bounds an extension to whole minutes within one session length', () => {
    expect(FocusExtend.safeParse({ minutes: 1 }).success).toBe(true);
    expect(FocusExtend.safeParse({ minutes: LIMITS.focusMinutes }).success).toBe(true);
    for (const minutes of [0, -1, A_FRACTION, LIMITS.focusMinutes + 1, '15']) {
      expect(FocusExtend.safeParse({ minutes }).success, String(minutes)).toBe(false);
    }
    expect(FocusExtend.safeParse({}).success).toBe(false);
    expect(FocusExtend.safeParse({ minutes: 5, sessionId: id }).success).toBe(false);
  });

  it('reads a running state with or without the session id', () => {
    expect(FocusState.parse({ ...active, sessionId: id })).toMatchObject({ sessionId: id });
    expect(FocusState.safeParse(active).success).toBe(true);
    expect(FocusState.safeParse({ ...active, sessionId: 'latest' }).success).toBe(false);
    expect(FocusState.safeParse({ active: false, sessionId: id }).success).toBe(false);
  });

  it('accepts a summary, also of a deleted profile with nothing held', () => {
    expect(FocusSummary.safeParse(focusSummaryFixture).success).toBe(true);
    expect(
      FocusSummary.safeParse({
        ...focusSummaryFixture,
        profileId: null,
        durationSeconds: 0,
        heldAlerts: [],
        longestThisWeek: false,
      }).success,
    ).toBe(true);
    expect(FocusEndReason.options).toEqual(['completed', 'stopped', 'replaced']);
  });

  it.each(Object.keys(focusSummaryFixture))('requires the summary field %s', (field) => {
    const summary = Object.fromEntries(
      Object.entries(focusSummaryFixture).filter(([key]) => key !== field),
    );
    expect(FocusSummary.safeParse(summary).success).toBe(false);
  });

  it('rejects an invalid summary', () => {
    for (const change of [
      { sessionId: null },
      { endedAt: 'yesterday' },
      { durationSeconds: -1 },
      { durationSeconds: 0.5 },
      { endReason: 'crashed' },
      { title: 'secret' },
    ]) {
      const result = FocusSummary.safeParse({ ...focusSummaryFixture, ...change });
      expect(result.success, JSON.stringify(change)).toBe(false);
    }
  });

  it('bounds the held alerts, in the list and in a summary', () => {
    const [held] = focusSummaryFixture.heldAlerts;
    const full = Array.from({ length: LIMITS.listSize }, () => held);
    const over = [...full, held];
    expect(HeldAlerts.safeParse({ items: full }).success).toBe(true);
    expect(HeldAlerts.safeParse({ items: over }).success).toBe(false);
    expect(HeldAlerts.safeParse({ items: [], total: 0 }).success).toBe(false);
    expect(FocusSummary.safeParse({ ...focusSummaryFixture, heldAlerts: over }).success).toBe(
      false,
    );
  });
});
