import { describe, expect, it } from 'vitest';

import { RETENTION_TARGETS } from '../../src/jobs/retention.js';

describe('focus retention targets', () => {
  it('keeps sessions and what they held, and ages out only the old queue', () => {
    expect(RETENTION_TARGETS).toEqual([
      { table: 'queued_alerts', column: 'queued_at', retainDays: 90 },
    ]);
  });
});
