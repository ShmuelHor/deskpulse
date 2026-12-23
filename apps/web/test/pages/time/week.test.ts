// biome-ignore-all lint/style/noMagicNumbers: the tests spell out dates and seconds

import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import type { WeekReport } from '@deskpulse/shared/reports';
import { describe, expect, it } from 'vitest';

import {
  appByDay,
  changeSoFar,
  dailyAverage,
  dayPairs,
  weekDates,
} from '../../../src/pages/time/week.js';

function weekOf(seconds: readonly number[]): WeekReport {
  return {
    ...responseFixtures.week,
    days: responseFixtures.week.days.map((day, index) => ({
      ...day,
      totalSeconds: seconds[index] ?? 0,
    })),
  };
}

describe('weekDates', () => {
  it('starts the week on Sunday and finds the week before it', () => {
    const wednesday = new Date(2026, 11, 23, 12);

    expect(weekDates(wednesday)).toEqual({
      start: '2026-12-20',
      previousStart: '2026-12-13',
      todayIndex: 3,
    });
  });

  it('keeps a Sunday in its own week, across a month', () => {
    expect(weekDates(new Date(2026, 10, 1, 0, 5))).toEqual({
      start: '2026-11-01',
      previousStart: '2026-10-25',
      todayIndex: 0,
    });
  });
});

describe('dayPairs', () => {
  it('pairs each day with the same weekday a week before and marks today and the future', () => {
    const days = dayPairs(weekOf([10, 20]), weekOf([1, 2, 3]), 1);

    expect(days[1]).toMatchObject({ seconds: 20, previousSeconds: 2, isToday: true });
    expect(days[2]).toMatchObject({ previousSeconds: 3, isFuture: true, isToday: false });
  });
});

describe('changeSoFar', () => {
  it('compares only the days already over', () => {
    const days = dayPairs(weekOf([100, 200, 5]), weekOf([50, 100, 900]), 2);

    expect(changeSoFar(days)).toBe(150);
  });

  it('has nothing to compare on the first day of the week', () => {
    expect(changeSoFar(dayPairs(weekOf([100]), weekOf([50]), 0))).toBeUndefined();
  });

  it('has nothing to compare when last week recorded nothing on those days', () => {
    expect(changeSoFar(dayPairs(weekOf([100]), weekOf([0]), 1))).toBeUndefined();
  });
});

describe('dailyAverage', () => {
  it('counts today among the days so far', () => {
    expect(dailyAverage(400, 3)).toBe(100);
  });
});

describe('appByDay', () => {
  it('reads one app across the week, zero where a day does not list it', () => {
    const week = weekOf([]);
    const [first, ...rest] = week.days;
    if (first === undefined) {
      throw new Error('the fixture has no days');
    }

    const seconds = appByDay({ ...week, days: [{ ...first, topApps: [] }, ...rest] }, 'code');

    expect(seconds.slice(0, 2)).toEqual([0, 9_000]);
  });
});
