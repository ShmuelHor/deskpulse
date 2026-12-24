import type { Profile } from '@deskpulse/shared/focus';
import { describe, expect, it } from 'vitest';

import { startFocus, stopFocus } from '../../src/use-cases/focus-sessions.js';
import { readLastSummary, readSummary } from '../../src/use-cases/focus-summaries.js';
import { createMemoryStore, type MemoryStore } from '../memory-store.js';

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1_440;
const LONG_MINUTES = 60;
const SHORT_MINUTES = 20;
const ZONE = 'Asia/Jerusalem';
/** Sunday 2026-11-08, 12:00 in Jerusalem: the first day of its week. */
const NOW = new Date('2026-11-08T10:00:00.000Z');

const profile: Profile = {
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'Deep work',
  mutedApps: [],
  exceptions: [],
  muteNewApps: false,
};

const later = (minutes: number): Date => new Date(NOW.getTime() + minutes * MINUTE_MS);

/** Runs one session of `minutes`, started `at` minutes from now, and returns its id. */
async function run(store: MemoryStore, at: number, minutes: number): Promise<string> {
  const { state } = await startFocus(store, { minutes }, later(at), ZONE);
  await stopFocus(store, later(at + minutes));
  return (state.active ? state.sessionId : undefined) ?? '';
}

describe('readSummary', () => {
  it('compares a session only with those that ended in the same week', async () => {
    const store = createMemoryStore({ profiles: [profile] });
    const lastWeek = await run(store, -DAY_MINUTES, LONG_MINUTES);
    const short = await run(store, 0, SHORT_MINUTES);
    const now = later(DAY_MINUTES);

    expect((await readSummary(store, short, now, ZONE)).longestThisWeek).toBe(true);
    const long = await run(store, SHORT_MINUTES, LONG_MINUTES);

    expect((await readSummary(store, short, now, ZONE)).longestThisWeek).toBe(false);
    expect((await readSummary(store, long, now, ZONE)).longestThisWeek).toBe(true);
    expect((await readSummary(store, lastWeek, now, ZONE)).longestThisWeek).toBe(true);
  });

  it('has none for an unknown session', async () => {
    await expect(readSummary(createMemoryStore(), profile.id, NOW, ZONE)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('readLastSummary', () => {
  it('is the session that finished last, one past its end included', async () => {
    const store = createMemoryStore({ profiles: [profile] });
    expect(await readLastSummary(store, NOW, ZONE)).toBeNull();
    const first = await run(store, 0, SHORT_MINUTES);
    await startFocus(store, { minutes: SHORT_MINUTES }, later(LONG_MINUTES), ZONE);

    const running = await readLastSummary(store, later(LONG_MINUTES + 1), ZONE);
    const over = await readLastSummary(store, later(LONG_MINUTES + SHORT_MINUTES), ZONE);

    expect(running?.sessionId).toBe(first);
    expect(over).toMatchObject({ endReason: 'completed' });
    expect(over?.sessionId).not.toBe(first);
  });
});
