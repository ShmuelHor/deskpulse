// @vitest-environment happy-dom
// biome-ignore-all lint/style/noMagicNumbers: the tests spell out clock times

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useToday } from '../../../src/pages/time/use-today.js';

const HOUR_MS = 3_600_000;

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Jerusalem');
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('useToday', () => {
  it.each([
    ['an ordinary day', new Date('2026-12-20T00:00:00+02:00'), 24],
    ['a 23 hour day', new Date('2026-03-27T00:00:00+02:00'), 23],
    ['a 25 hour day', new Date('2026-10-25T00:00:00+03:00'), 25],
  ])('turns over at local midnight after %s', (_, midnight, hours) => {
    vi.setSystemTime(midnight);
    const { result } = renderHook(() => useToday());
    const first = result.current.getDate();

    act(() => vi.advanceTimersByTime(hours * HOUR_MS - 1));
    expect(result.current.getDate()).toBe(first);
    act(() => vi.advanceTimersByTime(1));

    expect(result.current.getDate()).toBe(first + 1);
  });

  it('catches up when the window comes back after a sleep', () => {
    vi.setSystemTime(new Date('2026-12-20T23:00:00+02:00'));
    const { result } = renderHook(() => useToday());

    vi.setSystemTime(new Date('2026-12-22T08:00:00+02:00'));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(result.current.getDate()).toBe(22);
  });
});
