import type { QueuedAlert } from '@deskpulse/shared/alerts';
import { describe, expect, it } from 'vitest';

import { mergeAlerts } from '../../../src/pages/focus/held-alerts.js';

function held(ts: string): QueuedAlert {
  return { alert: { alertKey: 'thermal', type: 'thermal', ts, params: {} }, queuedAt: ts };
}

describe('mergeAlerts', () => {
  it('keeps each alert once', () => {
    const early = held('2026-11-08T10:00:00.000Z');
    const late = held('2026-11-08T10:20:00.000Z');

    expect(mergeAlerts([early], [early, late])).toEqual([early, late]);
  });
});
