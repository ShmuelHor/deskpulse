// biome-ignore-all lint/style/noMagicNumbers: the tests spell out seconds and tile sizes

import { describe, expect, it } from 'vitest';

import { formatDuration, formatPercent, formatWeekday } from '../../../src/pages/time/format.js';
import { ROW_PX, rowsThatFit } from '../../../src/pages/time/rows-that-fit.js';

describe('formatDuration', () => {
  it('writes hours and two-digit minutes', () => {
    expect(formatDuration(19_500, 'en')).toBe('5:25');
    expect(formatDuration(3_600, 'he')).toBe('1:00');
  });
});

describe('formatDuration under a minute', () => {
  it('does not read like no time at all', () => {
    expect(formatDuration(20, 'en')).toBe('\u200E<0:01');
    expect(formatDuration(0, 'en')).toBe('0:00');
  });
});

describe('formatPercent', () => {
  it('rounds to a whole percentage', () => {
    expect(formatPercent(0.556, 'en')).toBe('56%');
  });
});

describe('formatWeekday', () => {
  it('names a date by its weekday in the language', () => {
    expect(formatWeekday('2026-12-20', 'en')).toBe('Sun');
    expect(formatWeekday('2026-12-20', 'he')).toBe('\u05d0\u05f3');
  });
});

describe('rowsThatFit', () => {
  it('gives more rows to a taller tile', () => {
    expect(rowsThatFit(1, ROW_PX)).toBe(3);
    expect(rowsThatFit(2, ROW_PX)).toBe(9);
  });
});
