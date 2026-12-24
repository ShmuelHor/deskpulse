import { DEFAULT_ALERT_SENSITIVITY } from '@deskpulse/shared/settings';
import { describe, expect, it } from 'vitest';

import { conditionThresholds, SENSITIVITY_THRESHOLDS } from '../../src/domain/sensitivity.js';

const STORED = { memory: 10, cpu: 40, io: 30 };
const CUSTOM = { memory: 12, cpu: 70, io: 33 };

describe('conditionThresholds', () => {
  it('gives at normal what applied before the levels existed', () => {
    const before = { ...STORED, temperature: 95 };

    expect(conditionThresholds(STORED, DEFAULT_ALERT_SENSITIVITY)).toEqual(before);
    expect(conditionThresholds(STORED, undefined)).toEqual(before);
  });

  it('keeps the stored thresholds while no level was chosen', () => {
    expect(conditionThresholds(CUSTOM, undefined)).toEqual({ ...CUSTOM, temperature: 95 });
  });

  it('lets the chosen level of each resource decide over the stored number', () => {
    const chosen = { memory: 'low', cpu: 'high', io: 'low', temperature: 'high' } as const;

    expect(conditionThresholds(CUSTOM, { ...chosen, disk: 'normal' })).toEqual({
      memory: 20,
      cpu: 25,
      io: 45,
      temperature: 85,
    });
  });

  it('matches the SPEC table for the disk, warning and critical', () => {
    expect(Object.values(SENSITIVITY_THRESHOLDS).map((level) => level.disk)).toEqual([
      { warning: 90, critical: 97 },
      { warning: 85, critical: 95 },
      { warning: 80, critical: 90 },
    ]);
  });
});
