// @vitest-environment happy-dom
// biome-ignore-all lint/style/noMagicNumbers: the tests spell out tile sizes

import { LAYOUT_VERSION, type Layout } from '@deskpulse/shared/layouts/layout';
import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { definitionOf } from '../../../src/widgets/widget-registry.js';
import { renderTimePage, sundayWeek } from './render-time-page.js';

const WIDGETS = ['week-by-day', 'by-app', 'focus-week'] as const satisfies readonly WidgetId[];

function only(id: WidgetId, view?: string, w = 2, h = 2): Layout {
  return {
    version: LAYOUT_VERSION,
    widgets: [{ id, w, h, ...(view === undefined ? {} : { view }) }],
  };
}

const tile = (name: string): Promise<HTMLElement> => screen.findByRole('region', { name });

const emptyWeek = {
  ...sundayWeek,
  days: sundayWeek.days.map((day) => ({
    ...day,
    totalSeconds: 0,
    topApps: [],
    longestFocusStreakSeconds: 0,
  })),
  topApps: [],
  summary: { totalSeconds: 0, changePct: null },
};

afterEach(cleanup);

describe('Time page', () => {
  it('asks for this week and the week before', async () => {
    const request = renderTimePage();
    await tile('Week by day');

    const starts = request.mock.calls
      .filter(([name]) => name === 'week')
      .map(([, input]) => (input as { query: { start: string } }).query.start);
    expect(starts.sort()).toEqual(['2026-10-25', '2026-11-01']);
  });

  it('shows the week, the apps by name and the longest stretches', async () => {
    renderTimePage();

    const week = await tile('Week by day');
    expect(await within(week).findByLabelText(/^Sunday: 4:30/u)).toBeTruthy();
    const apps = await tile('By app');
    expect(await within(apps).findByText('Visual Studio Code')).toBeTruthy();
    const focus = await tile('Focus this week');
    expect(within(focus).getByText('Today')).toBeTruthy();
  });

  it('leaves the days still to come empty', async () => {
    renderTimePage({ getLayout: only('week-by-day') });

    const thursday = await screen.findByLabelText(/^Thursday:/u);

    expect(thursday.getAttribute('aria-label')).toContain('Thursday: –');
  });

  it('lists an app by its ID when the names cannot be read', async () => {
    renderTimePage({ listApps: new Error('down') });

    expect(await within(await tile('By app')).findByText('code')).toBeTruthy();
  });

  it('offers a retry when the week cannot be read', async () => {
    renderTimePage({ week: new Error('down') });

    expect(await screen.findByText('By app could not be loaded.')).toBeTruthy();
  });

  it('says so when nothing was recorded', async () => {
    renderTimePage({ week: emptyWeek });

    expect(await screen.findByText('No stretches recorded this week.')).toBeTruthy();
    expect(screen.getAllByText('Nothing recorded yet.')).toHaveLength(2);
  });

  it.each(WIDGETS.flatMap((id) => definitionOf(id).views.map((view) => [id, view] as const)))(
    'draws %s as %s',
    async (id, view) => {
      const errors = vi.spyOn(console, 'error');
      renderTimePage({ getLayout: only(id, view) });

      const region = await screen.findByRole('region');

      await vi.waitFor(() => expect(region.textContent).toMatch(/\d|app/u));
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    },
  );

  it('says there is nothing to compare with when the week before is empty', async () => {
    renderTimePage({ previousWeek: emptyWeek, getLayout: only('week-by-day') });

    expect(await screen.findByText('Nothing to compare with yet')).toBeTruthy();
    expect(screen.queryByText('Last week')).toBeNull();
  });

  it('shows an error, not an empty week, when only the week before fails', async () => {
    renderTimePage({ previousWeek: new Error('down'), getLayout: only('week-by-day') });

    expect(await screen.findByText('Week by day could not be loaded.')).toBeTruthy();
  });

  it('shows all seven days of focus in a one-row tile', async () => {
    renderTimePage({
      now: new Date('2026-11-07T12:00:00'),
      getLayout: {
        version: LAYOUT_VERSION,
        widgets: [{ id: 'focus-week', w: 2, h: 1, options: { compact: true } }],
      },
    });

    const focus = await tile('Focus this week');

    expect(await within(focus).findAllByRole('listitem')).toHaveLength(7);
    expect(within(focus).getByText('Sunday')).toBeTruthy();
  });

  it('gives an app with no time no row', async () => {
    const week = {
      ...sundayWeek,
      topApps: [
        { appId: 'code', seconds: 20 },
        { appId: 'firefox', seconds: 0 },
      ],
    };
    renderTimePage({ week, getLayout: only('by-app') });

    const apps = await tile('By app');

    expect(await within(apps).findAllByRole('listitem')).toHaveLength(1);
  });

  it('reads both weeks again on one retry', async () => {
    const request = renderTimePage({ week: new Error('down'), getLayout: only('week-by-day') });
    const retry = await screen.findByRole('button', { name: 'Try again' });
    const before = request.mock.calls.filter(([name]) => name === 'week').length;

    fireEvent.click(retry);

    await vi.waitFor(() =>
      expect(request.mock.calls.filter(([name]) => name === 'week')).toHaveLength(before + 2),
    );
  });

  it('gives a screen reader the values of a line chart', async () => {
    renderTimePage({ getLayout: only('week-by-day', 'line') });

    const chart = await screen.findByRole('img');

    expect(chart.getAttribute('aria-label')).toContain('This week: Sunday 4:30');
  });

  it('cuts the app list to the rows the tile holds', async () => {
    const week = {
      ...sundayWeek,
      topApps: Array.from({ length: 12 }, (_, index) => ({ appId: `app${index}`, seconds: 60 })),
    };
    renderTimePage({ week, getLayout: only('by-app', 'list', 2, 1) });

    const apps = await tile('By app');

    expect(await within(apps).findAllByRole('listitem')).toHaveLength(3);
  });
});
