// @vitest-environment happy-dom

import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FocusBanner } from '../../../src/pages/focus/focus-banner.js';
import { fakeClient, INACTIVE } from './fake-client.js';
import { renderFocus } from './render-focus.js';

const SLOW_TIMEOUT_MS = 30_000;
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
    await waitFor(() => expect(banner.textContent).toContain('Profile Deep work.'));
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
    answer('focusStop', responseFixtures.focusStop);
    answer('focusState', INACTIVE);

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
    answer('focusState', INACTIVE);
    answer('focusQueue', { items: [] });

    await act(() => vi.advanceTimersByTimeAsync(HALF_HOUR_MS + GRACE_MS));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('60 minutes of focus');
    expect(dialog.textContent).toContain('Battery low');
  });

  it('starts 25 more minutes with the same profile', async () => {
    const { client, answer, request } = fakeClient({ focusState: activeState() });
    renderFocus(<FocusBanner client={client} />);
    const stop = await screen.findByRole('button', { name: 'Stop focus' });
    answer('focusState', INACTIVE);
    await userEvent.click(stop);

    await userEvent.click(await screen.findByRole('button', { name: '25 more minutes' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('focusStart', {
        body: { profileId: PROFILE_ID, minutes: 25 },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
