// @vitest-environment happy-dom

import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FocusBanner } from '../../../src/pages/focus/focus-banner.js';
import { fakeClient, INACTIVE } from './fake-client.js';
import { renderFocus } from './render-focus.js';

const SLOW_TIMEOUT_MS = 30_000;
const MINUTE_MS = 60_000;
/** Longer than the query client's stale time, so a window focus reads again. */
const STALE_MS = 31_000;
const APART_MS = 5;
const OUTAGE_MS = 14_400_000;
/** The confirming read, the queue, and the read at the end with its retries. */
const MAX_OUTAGE_REQUESTS = 7;
/** 30 minutes before the fixture session ends. */
const NOW = new Date('2026-11-08T10:30:00.000Z');
const HALF_HOUR_MS = 1_800_000;
/** Past the grace the banner waits after the end time. */
const GRACE_MS = 2_000;
const PROFILE_ID = responseFixtures.listProfiles.items[0]?.id;
const HELD = {
  alert: {
    alertKey: 'battery-low',
    type: 'battery-low',
    ts: '2026-11-08T10:20:00.000Z',
    params: { percent: 14 },
  },
  queuedAt: '2026-11-08T10:20:00.000Z',
};

function activeState(): unknown {
  return {
    active: true,
    profileId: PROFILE_ID,
    startedAt: '2026-11-08T10:00:00.000Z',
    endsAt: '2026-11-08T11:00:00.000Z',
  };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('FocusBanner', { timeout: SLOW_TIMEOUT_MS }, () => {
  it('shows nothing and asks only for the state while focus is off', async () => {
    const { client, request } = fakeClient({ focusState: INACTIVE });
    renderFocus(<FocusBanner client={client} />);

    await waitFor(() => expect(request).toHaveBeenCalled());

    expect(screen.queryByRole('status')).toBeNull();
    expect(request.mock.calls.map(([name]) => name)).toEqual(['focusState']);
  });

  it('shows the time left, the profile and what is muted, without polling', async () => {
    const { client, request } = fakeClient({ focusState: activeState() });
    renderFocus(<FocusBanner client={client} />);

    const banner = await screen.findByRole('status');
    await waitFor(() => expect(banner.textContent).toContain('Profile \u2068Deep work\u2069.'));
    expect(banner.textContent).toContain('30 min left');
    const calls = request.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS / 2));

    expect(banner.textContent).toContain('15 min left');
    expect(request.mock.calls).toHaveLength(calls);
  });

  it('sums up a session stopped from the banner, with what it held', async () => {
    const { client, answer } = fakeClient({
      focusState: activeState(),
      focusQueue: { items: [HELD] },
    });
    renderFocus(<FocusBanner client={client} />);
    const stop = await screen.findByRole('button', { name: 'Stop focus' });
    answer('focusStop', () => {
      answer('focusState', INACTIVE);
      return responseFixtures.focusStop;
    });

    await userEvent.click(stop);

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('30 minutes of focus');
    expect(dialog.textContent).toContain('Battery low');
  });

  it('sums up a session that ran out, and keeps alerts the service already dropped', async () => {
    const { client, answer, request } = fakeClient({
      focusState: activeState(),
      focusQueue: { items: [HELD] },
    });
    renderFocus(<FocusBanner client={client} />);
    await screen.findByRole('status');
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('focusQueue', undefined, expect.anything()),
    );
    answer('focusQueue', { items: [] });
    // The service still calls it running just before the end.
    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS - GRACE_MS));
    answer('focusState', INACTIVE);
    await act(() => vi.advanceTimersByTimeAsync(2 * GRACE_MS));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('60 minutes of focus');
    expect(dialog.textContent).toContain('Battery low');
  });

  it('starts 25 more minutes with the same profile', async () => {
    const { client, answer, request } = fakeClient({ focusState: activeState() });
    renderFocus(<FocusBanner client={client} />);
    const stop = await screen.findByRole('button', { name: 'Stop focus' });
    answer('focusStop', () => {
      answer('focusState', INACTIVE);
      return responseFixtures.focusStop;
    });
    await userEvent.click(stop);

    await userEvent.click(await screen.findByRole('button', { name: '25 more minutes' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('focusStart', {
        body: { profileId: PROFILE_ID, minutes: 25 },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('gives no length for a session that was stopped somewhere else', async () => {
    const { client, answer } = fakeClient({ focusState: activeState() });
    renderFocus(<FocusBanner client={client} />);
    await screen.findByRole('status');
    answer('focusState', INACTIVE);

    await act(() => vi.advanceTimersByTimeAsync(STALE_MS));
    act(() => void window.dispatchEvent(new Event('focus')));

    const dialog = await screen.findByRole('dialog', { name: 'Focus ended' });
    expect(dialog.textContent).not.toMatch(/minutes of focus|\d\d:\d\d(?! [AP]M)/u);
  });

  it('ends the session after the computer slept past the end time', async () => {
    const { client, answer } = fakeClient({ focusState: activeState() });
    renderFocus(<FocusBanner client={client} />);
    await screen.findByRole('status');
    answer('focusState', INACTIVE);

    // Timers stand still while suspended: only the clock moves.
    vi.setSystemTime(new Date('2026-11-08T11:20:00.000Z'));
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS));

    expect(await screen.findByRole('dialog', { name: 'Focus ended' })).toBeTruthy();
    expect(screen.queryByText(/min left/u)).toBeNull();
  });

  it('ends on time when the read fails, and reads again until it is answered', async () => {
    const { client, answer, request } = fakeClient({ focusState: activeState() });
    renderFocus(<FocusBanner client={client} />);
    await screen.findByRole('status');
    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS - MINUTE_MS));
    answer('focusState', () => {
      throw new Error('down');
    });

    await act(() => vi.advanceTimersByTimeAsync(2 * MINUTE_MS));

    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(/min left/u)).toBeNull();
    answer('focusState', INACTIVE);
    await act(() => vi.advanceTimersByTimeAsync(2 * MINUTE_MS));
    const reads = request.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS));
    expect(request.mock.calls).toHaveLength(reads);
  });

  it.each([0, APART_MS])(
    'gives no length when two return events arrive %i ms apart after a suspend',
    async (apart) => {
      const { client, answer } = fakeClient({ focusState: activeState() });
      renderFocus(<FocusBanner client={client} />);
      await screen.findByRole('status');
      answer('focusState', INACTIVE);
      vi.setSystemTime(new Date('2026-11-08T14:00:00.000Z'));

      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        if (apart > 0) {
          await vi.advanceTimersByTimeAsync(apart);
        }
        window.dispatchEvent(new Event('focus'));
      });

      expect(await screen.findByRole('dialog', { name: 'Focus ended' })).toBeTruthy();
    },
  );

  it('stops reading after a few tries in a long outage, and reads again on return', async () => {
    const { client, answer, request } = fakeClient({ focusState: activeState() });
    const { notifier } = renderFocus(<FocusBanner client={client} />);
    await screen.findByRole('status');
    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS - MINUTE_MS));
    answer('focusState', () => {
      throw new Error('down');
    });
    for (const name of ['focusQueue', 'listProfiles', 'listKnownApps']) {
      answer(name, () => {
        throw new Error('down');
      });
    }
    const before = request.mock.calls.length;

    await act(() => vi.advanceTimersByTimeAsync(OUTAGE_MS));

    expect(request.mock.calls.length - before).toBeLessThanOrEqual(MAX_OUTAGE_REQUESTS);
    expect(notifier.error).toHaveBeenCalledTimes(1);
    const settled = request.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS));
    expect(request.mock.calls).toHaveLength(settled);

    answer('focusState', INACTIVE);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(request.mock.calls).toHaveLength(settled + 1);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(request.mock.calls).toHaveLength(settled + 1);
  });

  it('does not cover a newer session with the old summary when the queue is slow', async () => {
    const { client, answer } = fakeClient({ focusState: activeState() });
    const { queryClient } = renderFocus(<FocusBanner client={client} />);
    await screen.findByRole('status');
    let release: (queue: unknown) => void = () => undefined;
    answer(
      'focusQueue',
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    await act(async () => void queryClient.setQueryData(['focusState'], INACTIVE));
    await act(
      async () =>
        void queryClient.setQueryData(['focusState'], {
          ...(activeState() as object),
          startedAt: '2026-11-08T10:29:00.000Z',
        }),
    );
    await act(async () => release({ items: [HELD] }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
