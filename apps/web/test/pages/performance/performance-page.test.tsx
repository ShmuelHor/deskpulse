// @vitest-environment happy-dom
// biome-ignore-all lint/style/noMagicNumbers: the tests spell out readings

import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import type { Layout } from '@deskpulse/shared/layouts/layout';
import type { Incident } from '@deskpulse/shared/system';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GatewayClient } from '../../../src/api/gateway.js';
import { createQueryClient } from '../../../src/app/query-client.js';
import { bundledResources } from '../../../src/i18n/bundled.js';
import { createI18n } from '../../../src/i18n/i18n.js';
import type { Language } from '../../../src/i18n/languages.js';
import { formatDuration } from '../../../src/pages/performance/format.js';
import { PerformancePage } from '../../../src/pages/performance/performance-page.js';
import { fakeNotifier } from '../../support/fake-notifier.js';
import { renderWithTheme } from '../../support/render-with-theme.js';

/** The query client retries a failed read once, after a second. */
const RETRY_TIMEOUT_MS = 5000;
const SLOW_TIMEOUT_MS = 30_000;
/** Built from local time, so the day is the same in every time zone. */
const NOW = new Date(2026, 10, 8, 20, 0);
const local = (hour: number, minute = 0): string =>
  new Date(2026, 10, 8, hour, minute).toISOString();

const POINT = { ts: local(8), cpu: 1, memory: 1, io: 1 };

function incident(
  n: number,
  type: Incident['type'],
  comm: string,
  overrides: Partial<Incident> = {},
): Incident {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    type,
    start: local(9 + n),
    end: local(9 + n, 4),
    peak: 50,
    culprits: [{ pid: n + 1, comm, container: null, cpuPct: 50, rssBytes: 1_000 }],
    ...overrides,
  };
}

const APPS = { items: [{ id: 'google-chrome', name: 'Chrome', icon: null }] };

function answers(incidents: Incident[], overrides: Record<string, unknown> = {}): unknown {
  return {
    systemTimeline: { date: '2026-11-08', points: [POINT], incidents },
    systemIncidents: { items: incidents },
    batteryNow: responseFixtures.batteryNow,
    batteryHealthTrend: responseFixtures.batteryHealthTrend,
    batteryPowerByApp: { items: [{ appId: 'google-chrome', averageW: 11, seconds: 60 }] },
    listApps: APPS,
    getLayout: null,
    ...overrides,
  };
}

interface Rendered {
  readonly i18n: ReturnType<typeof createI18n>;
  readonly request: ReturnType<typeof vi.fn>;
}

/** `pinned: false` lets the page read the clock itself. */
function renderPage(data: unknown, language: Language = 'en', pinned = true): Rendered {
  const table = data as Record<string, unknown>;
  const request = vi.fn((name: string, _input?: unknown) => {
    const answer = table[name];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  const i18n = createI18n(bundledResources, document.createElement('html'));
  void i18n.changeLanguage(language);
  renderWithTheme(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient(fakeNotifier())}>
        <PerformancePage
          client={{ request } as unknown as GatewayClient}
          {...(pinned ? { now: NOW } : {})}
        />
      </QueryClientProvider>
    </I18nextProvider>,
    language,
  );
  return { i18n, request };
}

const tile = (name: string): Promise<HTMLElement> => screen.findByRole('region', { name });
/** The text without the isolation marks that surround names inside sentences. */
const textOf = (element: HTMLElement): string =>
  (element.textContent ?? '').replace(/[\u2068\u2069]/gu, '');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Performance page', { timeout: SLOW_TIMEOUT_MS }, () => {
  it('says how often the computer got stuck, when, and which app to blame', async () => {
    renderPage(answers([incident(1, 'memory', 'chrome'), incident(2, 'cpu', 'chrome')]));

    const slowdowns = await tile('Slowdowns today');
    await within(slowdowns).findByText(/got stuck 2 times today, 8 min in total/);
    expect(textOf(slowdowns)).toContain('Mostly while Chrome was running.');
    expect(within(slowdowns).getByText('Memory filled up')).toBeTruthy();
    expect(within(slowdowns).getByRole('img', { name: /The processor was busy/ })).toBeTruthy();
    expect(textOf(slowdowns)).toContain("Heaviest apps in this week's 2 slowdowns: Chrome (2)");
  });

  it('says one freeze once, with a row for each resource in it', async () => {
    const span = { start: local(9), end: local(9, 4) };
    renderPage(
      answers([
        incident(1, 'memory', 'chrome', span),
        incident(2, 'io', 'chrome', span),
        incident(3, 'cpu', 'chrome', span),
      ]),
    );

    const slowdowns = await tile('Slowdowns today');
    await within(slowdowns).findByText(/got stuck once today, for 4 min/);
    expect(within(slowdowns).getAllByRole('listitem')).toHaveLength(3);
    expect(textOf(slowdowns)).toContain("Heaviest app in this week's slowdown: Chrome (1)");
  });

  it('uses the Hebrew dual for two slowdowns', async () => {
    const { i18n } = renderPage(
      answers([incident(1, 'memory', 'chrome'), incident(2, 'cpu', 'chrome')]),
      'he',
    );
    const dual = i18n.t('slowdowns.summary_two', {
      ns: 'performance',
      duration: formatDuration(8 * 60_000, 'he'),
    });

    expect(await screen.findByText(dual, { exact: false })).toBeTruthy();
  });

  it('moves on to the new day at local midnight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 10, 8, 23, 50));
    const { request } = renderPage(answers([]), 'en', false);
    await screen.findByText('No slowdowns today.');
    const dates = (): unknown[] =>
      request.mock.calls
        .filter(([name]) => name === 'systemTimeline')
        .map(([, input]) => (input as { query: { date: string } }).query.date);

    await act(() => vi.advanceTimersByTimeAsync(11 * 60_000));

    expect(dates()).toContain('2026-11-09');
  });

  it('reads the clock again when the window is shown after sleeping', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 10, 8, 23, 50));
    const { request } = renderPage(answers([]), 'en', false);
    await screen.findByText('No slowdowns today.');

    // The clock jumps without the timer firing, as after a suspend.
    vi.setSystemTime(new Date(2026, 10, 9, 8, 0));
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(request).toHaveBeenCalledWith(
      'systemTimeline',
      { query: { date: '2026-11-09' } },
      expect.anything(),
    );
  });

  it('reads the clock again when the window gets focus', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 10, 8, 23, 50));
    const { request } = renderPage(answers([]), 'en', false);
    await screen.findByText('No slowdowns today.');

    vi.setSystemTime(new Date(2026, 10, 9, 8, 0));
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(request).toHaveBeenCalledWith(
      'systemTimeline',
      { query: { date: '2026-11-09' } },
      expect.anything(),
    );
  });

  it('lets an open slowdown last until the last reading, not until the clock', async () => {
    renderPage(
      answers([incident(1, 'cpu', 'chrome', { end: null })], {
        systemTimeline: {
          date: '2026-11-08',
          points: [POINT, { ...POINT, ts: local(10, 7) }],
          incidents: [incident(1, 'cpu', 'chrome', { end: null })],
        },
      }),
    );

    expect(await screen.findByText(/for 7 min/)).toBeTruthy();
  });

  it('says that a calm day was calm', async () => {
    renderPage(answers([]));

    expect(await screen.findByText('No slowdowns today.')).toBeTruthy();
    expect(screen.getByText(/Watching since/)).toBeTruthy();
    expect(screen.getByText('Heat and memory look normal today.')).toBeTruthy();
  });

  it('does not call a day calm when nothing was collected', async () => {
    renderPage(answers([], { systemTimeline: { date: '2026-11-08', points: [], incidents: [] } }));

    const slowdowns = await tile('Slowdowns today');
    expect(await within(slowdowns).findByText(/No data yet today/)).toBeTruthy();
    expect(screen.queryByText('No slowdowns today.')).toBeNull();
    expect(screen.queryByText('Heat and memory look normal today.')).toBeNull();
  });

  it('shows heat, a suspected leak and the battery', async () => {
    renderPage(
      answers([
        incident(1, 'thermal', 'chrome', { peak: 97 }),
        incident(2, 'memory-leak', 'chrome', { peak: 1_610_612_736 }),
      ]),
    );

    const heat = await tile('Heat and memory');
    await within(heat).findByText('Once, up to 97°C');
    expect(textOf(heat)).toContain('Chromegrowing 1.5 GB an hour');
    const battery = await tile('Battery detail');
    expect(await within(battery).findByText('312')).toBeTruthy();
    expect(within(battery).getByText('3:35 left')).toBeTruthy();
    expect(await within(battery).findByText(/Chrome/)).toBeTruthy();
  });

  it('says that a battery read failed, with a retry, instead of "no data"', async () => {
    renderPage(
      answers([], {
        batteryHealthTrend: new Error('down'),
        batteryPowerByApp: new Error('down'),
      }),
    );

    const battery = await tile('Battery detail');
    await vi.waitFor(
      () => expect(within(battery).getAllByRole('button', { name: /Try again/ })).toHaveLength(2),
      { timeout: RETRY_TIMEOUT_MS },
    );
    expect(within(battery).queryByText('No data yet')).toBeNull();
  });

  it('says that the week could not be read', async () => {
    renderPage(answers([], { systemIncidents: new Error('down') }));

    expect(
      await screen.findByText(/This week could not be loaded/, {}, { timeout: RETRY_TIMEOUT_MS }),
    ).toBeTruthy();
  });

  it('shows fewer rows rather than cut one when the tile is too small', async () => {
    // happy-dom lays nothing out, so a body is said to overflow while it holds over two rows.
    const rows = (element: Element): number => element.querySelectorAll('li').length;
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return rows(this) > 2 ? 100 : 0;
    });
    renderPage(answers([1, 2, 3, 4].map((n) => incident(n, n % 2 ? 'memory' : 'cpu', 'chrome'))));

    const slowdowns = await tile('Slowdowns today');
    await within(slowdowns).findByText(/got stuck 4 times/);

    expect(within(slowdowns).getAllByRole('listitem')).toHaveLength(2);
    expect(within(slowdowns).getByText('And 2 more earlier today')).toBeTruthy();
  });

  it('shows no power widget, because no route serves it yet', async () => {
    renderPage(answers([]));

    await tile('Slowdowns today');
    expect(screen.queryByRole('region', { name: 'Power' })).toBeNull();
  });

  it('hides the battery widget on a computer without a battery', async () => {
    renderPage(answers([], { batteryNow: null }));

    await screen.findByText('No slowdowns today.');
    expect(screen.queryByRole('region', { name: 'Battery detail' })).toBeNull();
  });

  it('shows the compact view from the saved layout', async () => {
    const layout: Layout = {
      version: 1,
      widgets: [
        { id: 'slowdowns-today', w: 2, h: 1, options: { compact: true } },
        { id: 'heat-memory', w: 2, h: 1, options: { compact: true } },
        { id: 'battery-detail', w: 2, h: 1, options: { compact: true } },
      ],
    };
    renderPage(answers([incident(1, 'memory', 'chrome')], { getLayout: layout }));

    const slowdowns = await tile('Slowdowns today');
    await within(slowdowns).findByText(/got stuck once today/);
    expect(within(slowdowns).queryByRole('img')).toBeNull();
    expect(screen.queryByText('Something here is worth a look.')).toBeNull();
    expect(within(await tile('Battery detail')).getByText('64% · 3:35 left')).toBeTruthy();
  });

  it('offers a retry when the system data cannot be read', async () => {
    renderPage(answers([], { systemTimeline: new Error('down') }));

    const slowdowns = await tile('Slowdowns today');
    expect(
      await within(slowdowns).findByRole(
        'button',
        { name: 'Try again' },
        { timeout: RETRY_TIMEOUT_MS },
      ),
    ).toBeTruthy();
  });

  it('shows hostile app, process and container names as plain text', async () => {
    const markup = '<img src=x onerror=alert(1)>';
    const override = '\u202Eevil';
    renderPage(
      answers(
        [
          incident(1, 'memory', markup),
          incident(2, 'cpu', 'node', {
            culprits: [{ pid: 9, comm: 'node', container: override, cpuPct: 1, rssBytes: 1 }],
          }),
          incident(3, 'memory-leak', '"><script>x</script>'),
        ],
        {
          listApps: { items: [{ id: 'evil', name: '<b>bold</b>' }] },
          batteryPowerByApp: { items: [{ appId: 'evil', averageW: 1, seconds: 1 }] },
        },
      ),
    );

    const slowdowns = await tile('Slowdowns today');
    await within(slowdowns).findByText(markup, { selector: 'bdi' });
    expect(within(slowdowns).getByText(override, { selector: 'bdi' })).toBeTruthy();
    expect(await within(await tile('Battery detail')).findByText(/<b>bold<\/b>/)).toBeTruthy();
    expect(textOf(await tile('Heat and memory'))).toContain('<script>x</script>');
    expect(document.querySelector('img[src="x"], script, b')).toBeNull();
  });
});
