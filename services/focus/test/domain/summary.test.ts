import type { QueuedAlert } from '@deskpulse/shared/alerts';
import { FocusSummary } from '@deskpulse/shared/focus';
import { describe, expect, it } from 'vitest';

import type { StoredSession } from '../../src/domain/focus-session.js';
import { weekOf } from '../../src/domain/local-time.js';
import { isFinished, type SummaryInput, summarize } from '../../src/domain/summary.js';

const END_MS = Date.parse('2026-11-08T11:00:00.000Z');
const EARLY_MS = Date.parse('2026-11-08T10:45:00.000Z');
const FULL_SECONDS = 3_600;
const EARLY_SECONDS = 2_700;
const JERUSALEM = 'Asia/Jerusalem';

const session: StoredSession = {
  id: '00000000-0000-4000-8000-000000000001',
  profileId: '00000000-0000-4000-8000-0000000000aa',
  startedAtMs: Date.parse('2026-11-08T10:00:00.000Z'),
  endsAtMs: END_MS,
  mutedApps: [],
  endedAtMs: null,
  endReason: null,
  heldTotal: 1,
};

const held: QueuedAlert = {
  alert: {
    alertKey: 'thermal:a',
    type: 'thermal',
    ts: '2026-11-08T10:10:00.000Z',
    params: { celsius: 95 },
  },
  queuedAt: '2026-11-08T10:10:00.000Z',
};

const summaryOf = (
  changes: Partial<StoredSession>,
  input: Partial<SummaryInput> = {},
): FocusSummary =>
  FocusSummary.parse(
    summarize({
      session: { ...session, ...changes },
      held: [held],
      longestThisWeek: true,
      ...input,
    }),
  );

describe('isFinished', () => {
  it('counts a session past its end as finished before anything closes it', () => {
    expect(isFinished(session, END_MS - 1)).toBe(false);
    expect(isFinished(session, END_MS)).toBe(true);
    expect(isFinished({ ...session, endedAtMs: EARLY_MS }, EARLY_MS)).toBe(true);
  });
});

describe('summarize', () => {
  it('reports a session that ran out and is not closed yet as completed', () => {
    expect(summaryOf({})).toEqual({
      sessionId: session.id,
      profileId: session.profileId,
      startedAt: '2026-11-08T10:00:00.000Z',
      endedAt: '2026-11-08T11:00:00.000Z',
      durationSeconds: FULL_SECONDS,
      endReason: 'completed',
      heldAlerts: [held],
      heldAlertsTotal: 1,
      longestThisWeek: true,
    });
  });

  it('keeps the real end, the reason and a total beyond what is listed', () => {
    const summary = summaryOf({ endedAtMs: EARLY_MS, endReason: 'replaced', heldTotal: 7 });

    expect(summary).toMatchObject({
      durationSeconds: EARLY_SECONDS,
      endReason: 'replaced',
      heldAlertsTotal: 7,
    });
  });

  it.each([
    ['ran out before the upgrade', { heldTotal: null }],
    ['was closed by an older version', { endedAtMs: END_MS }],
  ])('has no held alerts for a session that %s', (_case, changes) => {
    expect(summaryOf(changes)).toMatchObject({ heldAlerts: null, heldAlertsTotal: null });
  });

  it('derives the reason of a session closed without one', () => {
    expect(summaryOf({ endedAtMs: EARLY_MS }).endReason).toBe('stopped');
    expect(summaryOf({ endedAtMs: END_MS }).endReason).toBe('completed');
  });
});

describe('weekOf', () => {
  it('runs from Sunday to Sunday in the zone, across a clock change', () => {
    // Saturday 23:30 UTC is already Sunday in Jerusalem; DST ends on 2026-10-25.
    const week = weekOf(Date.parse('2026-10-24T23:30:00.000Z'), JERUSALEM);

    expect(new Date(week.fromMs).toISOString()).toBe('2026-10-24T21:00:00.000Z');
    expect(new Date(week.toMs).toISOString()).toBe('2026-10-31T22:00:00.000Z');
  });
});
