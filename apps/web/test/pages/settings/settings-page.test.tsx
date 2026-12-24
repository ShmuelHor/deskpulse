// @vitest-environment happy-dom

import { settingsFixture } from '@deskpulse/shared/fixtures/data';
import { DEFAULT_ALERT_SENSITIVITY, type Settings } from '@deskpulse/shared/settings';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GatewayClient } from '../../../src/api/gateway.js';
import { createQueryClient } from '../../../src/app/query-client.js';
import { bundledResources } from '../../../src/i18n/bundled.js';
import { createI18n } from '../../../src/i18n/i18n.js';
import { SettingsPage } from '../../../src/pages/settings/settings-page.js';
import { fakeNotifier } from '../../support/fake-notifier.js';
import { renderWithTheme } from '../../support/render-with-theme.js';

/** The app's query client retries a failed read once, after a backoff. */
const RETRY_TIMEOUT_MS = 5000;
const ERROR_TEST_TIMEOUT_MS = 10_000;
/** Finding controls by role is slow in happy-dom, and slower when every test file runs. */
const PAGE_TEST_TIMEOUT_MS = 20_000;
const HOSTILE_NAME = '<img src=x onerror=alert(1)>';
/** How often the repeated-choice test flips the switch. */
const CLICKS = 3;

const RESOURCE_LABELS = ['Memory', 'Processor', 'Disk activity', 'Temperature', 'Disk space'];

function withoutLevels({ alertSensitivity: _levels, ...settings }: Settings): Settings {
  return settings;
}

const SAVED: Settings = { ...settingsFixture, language: 'en', theme: 'light' };

const KNOWN_APPS = {
  items: [
    { appId: 'keepassxc', name: 'KeePassXC', source: 'desktop' },
    { appId: 'slack', name: 'Slack', source: 'desktop' },
    { appId: 'evil', name: HOSTILE_NAME, source: 'desktop' },
    { appId: 'org.gnome.Nautilus', name: null, source: 'desktop' },
  ],
};

interface Gateway {
  readonly client: GatewayClient;
  /** What the gateway holds; a test writes to it to act as another window. */
  stored: Settings;
  readonly writes: Settings[];
  failing: Set<string>;
  /** While on, a write stays open until the test settles it. */
  holding: boolean;
  readonly held: { resolve: () => void; reject: () => void }[];
}

function fakeGateway(): Gateway {
  const gateway: Gateway = {
    stored: structuredClone(SAVED),
    writes: [],
    failing: new Set(),
    holding: false,
    held: [],
    client: {
      request: vi.fn(async (name: string, input?: { body?: Settings }) => {
        if (gateway.failing.has(name)) {
          throw new Error('down');
        }
        if (name === 'listKnownApps') {
          return structuredClone(KNOWN_APPS);
        }
        if (name === 'updateSettings' && input?.body !== undefined) {
          if (gateway.holding) {
            await new Promise<void>((resolve, reject) =>
              gateway.held.push({ resolve, reject: () => reject(new Error('down')) }),
            );
          }
          gateway.writes.push(input.body);
          gateway.stored = input.body;
        }
        return structuredClone(gateway.stored);
      }),
    } as unknown as GatewayClient,
  };
  return gateway;
}

function renderPage(client: GatewayClient): {
  /** Closes the page and keeps the rest of the app, as navigating away does. */
  leave: () => void;
  notifier: ReturnType<typeof fakeNotifier>;
  i18n: ReturnType<typeof createI18n>;
} {
  const notifier = fakeNotifier();
  const i18n = createI18n(bundledResources, document.createElement('html'));
  void i18n.changeLanguage('en');
  const queryClient = createQueryClient(notifier);
  const app = (page: React.ReactNode): React.JSX.Element => (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{page}</QueryClientProvider>
    </I18nextProvider>
  );
  const { rerender } = renderWithTheme(app(<SettingsPage client={client} />));
  return { notifier, i18n, leave: () => rerender(app(null)) };
}

/** Waits for the nth write to be open, then lets it succeed or fail. */
async function settle(gateway: Gateway, nth: number, outcome: 'resolve' | 'reject'): Promise<void> {
  await waitFor(() => expect(gateway.held).toHaveLength(nth));
  gateway.held[nth - 1]?.[outcome]();
}

const pauseSwitch = (): Promise<HTMLElement> =>
  screen.findByRole('switch', { name: 'Pause tracking' });
const excluded = (): HTMLElement => screen.getByRole('group', { name: 'Apps not to track' });
const neverMuted = (): HTMLElement =>
  screen.getByRole('group', { name: 'Apps that are never muted' });

afterEach(cleanup);

describe('Settings page', { timeout: PAGE_TEST_TIMEOUT_MS }, () => {
  it('shows a skeleton, not default values, while the settings load', () => {
    renderPage({ request: () => new Promise(() => undefined) } as unknown as GatewayClient);

    expect(document.querySelector('[aria-busy]')).not.toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it(
    'says the settings could not be loaded, shows no values, and reads again on request',
    async () => {
      const user = userEvent.setup();
      const gateway = fakeGateway();
      gateway.failing.add('getSettings');
      renderPage(gateway.client);

      await screen.findByText('Settings could not be loaded.', {}, { timeout: RETRY_TIMEOUT_MS });
      expect(screen.queryByRole('switch')).toBeNull();
      gateway.failing.clear();
      await user.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await pauseSwitch()).toHaveProperty('checked', false);
    },
    ERROR_TEST_TIMEOUT_MS,
  );

  it(
    'says the apps could not be read instead of showing that there are none',
    async () => {
      const gateway = fakeGateway();
      gateway.failing.add('listKnownApps');
      renderPage(gateway.client);

      await waitFor(
        () =>
          expect(screen.getAllByText('The apps on this computer could not be read.')).toHaveLength(
            2,
          ),
        { timeout: RETRY_TIMEOUT_MS },
      );
      expect(screen.queryByText('No apps have been found on this computer yet.')).toBeNull();
      // The stored choice can still be taken off.
      expect(within(excluded()).getByRole('checkbox', { name: 'keepassxc' })).toHaveProperty(
        'checked',
        true,
      );
    },
    ERROR_TEST_TIMEOUT_MS,
  );

  it('pauses tracking as soon as the switch is flipped, leaving everything else', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    const { notifier } = renderPage(gateway.client);

    await user.click(await pauseSwitch());

    await waitFor(() => expect(gateway.writes).toEqual([{ ...SAVED, trackingPaused: true }]));
    await waitFor(() => expect(notifier.success).toHaveBeenCalledWith('settings:toast.saved'));
  });

  it('does not undo a pause made elsewhere after the page was opened', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    await pauseSwitch();

    gateway.stored = { ...gateway.stored, trackingPaused: true, systemApps: ['slack'] };
    await user.click(screen.getByRole('button', { name: 'Hebrew' }));

    await waitFor(() => expect(gateway.writes).toHaveLength(1));
    expect(gateway.writes[0]).toEqual({
      ...SAVED,
      language: 'he',
      trackingPaused: true,
      systemApps: ['slack'],
    });
  });

  it('keeps a change that could not be saved, says so, and saves it on retry', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    const pause = await pauseSwitch();
    gateway.failing.add('updateSettings');

    await user.click(pause);

    await screen.findByText('Your change was not saved and is not in effect.');
    expect(pause).toHaveProperty('checked', true);
    gateway.failing.clear();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(gateway.writes).toEqual([{ ...SAVED, trackingPaused: true }]));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull());
  });

  it('goes back to the saved value and look when an unsaved change is discarded', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    const { i18n } = renderPage(gateway.client);
    await pauseSwitch();
    gateway.failing.add('updateSettings');

    await user.click(screen.getByRole('button', { name: 'Hebrew' }));
    await waitFor(() => expect(i18n.resolvedLanguage).toBe('he'));
    await user.click(
      await screen.findByRole('button', { name: i18n.t('settings:unsaved.discard') }),
    );

    await waitFor(() => expect(i18n.resolvedLanguage).toBe('en'));
    expect(gateway.writes).toEqual([]);
  });

  it('saves the chosen theme and palette', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    await pauseSwitch();

    await user.click(screen.getByRole('button', { name: 'Dark' }));
    await user.click(screen.getByRole('radio', { name: 'Ocean' }));

    await waitFor(() =>
      expect(gateway.stored).toEqual({ ...SAVED, theme: 'dark', palette: 'ocean' }),
    );
    expect(screen.getAllByRole('radio')).toHaveLength(10);
  });

  it('adds and removes apps in both lists and keeps the stored quiet hours', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    await screen.findAllByRole('checkbox', { name: 'Slack' });

    await user.click(within(excluded()).getByRole('checkbox', { name: 'Slack' }));
    await user.click(within(excluded()).getByRole('checkbox', { name: 'KeePassXC' }));
    await user.click(within(neverMuted()).getByRole('checkbox', { name: 'Slack' }));

    await waitFor(() =>
      expect(gateway.stored).toEqual({
        ...SAVED,
        privacy: { excludedApps: ['slack'] },
        systemApps: [...SAVED.systemApps, 'slack'],
      }),
    );
    expect(gateway.stored.quietHours).toEqual(SAVED.quietHours);
  });

  it('does not offer built-in system apps as never-muted choices', async () => {
    renderPage(fakeGateway().client);
    await screen.findAllByRole('checkbox', { name: 'Slack' });

    expect(within(neverMuted()).queryByRole('checkbox', { name: 'org.gnome.Nautilus' })).toBeNull();
  });

  it('shows a hostile app name as text', async () => {
    renderPage(fakeGateway().client);

    await screen.findAllByRole('checkbox', { name: HOSTILE_NAME });

    expect(document.querySelector('img')).toBeNull();
  });

  it('does not resend a confirmed resume over a pause made elsewhere meanwhile', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    gateway.stored = { ...SAVED, trackingPaused: true };
    renderPage(gateway.client);
    const pause = await pauseSwitch();
    gateway.holding = true;

    await user.click(pause);
    await waitFor(() => expect(gateway.held).toHaveLength(1));
    await user.click(screen.getByRole('radio', { name: 'Ocean' }));
    gateway.holding = false;
    const pausedElsewhere = vi.mocked(gateway.client.request);
    const answer = pausedElsewhere.getMockImplementation();
    pausedElsewhere.mockImplementationOnce(async (...args) => {
      gateway.stored = { ...gateway.stored, trackingPaused: true };
      return answer?.(...args) as never;
    });
    await settle(gateway, 1, 'resolve');

    await waitFor(() => expect(gateway.writes).toHaveLength(2));
    expect(gateway.writes[1]).toEqual({ ...SAVED, trackingPaused: true, palette: 'ocean' });
  });

  it('writes nothing more once a repeated choice is confirmed, and stays paused', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    const { notifier } = renderPage(gateway.client);
    const pause = await pauseSwitch();
    gateway.holding = true;

    await user.click(pause);
    await waitFor(() => expect(gateway.held).toHaveLength(1));
    await user.click(pause);
    await user.click(pause);
    await settle(gateway, 1, 'resolve');

    await waitFor(() => expect(notifier.success).toHaveBeenCalledTimes(CLICKS));
    expect(gateway.held).toHaveLength(1);
    expect(gateway.writes).toEqual([{ ...SAVED, trackingPaused: true }]);
    expect(pause).toHaveProperty('checked', true);
  });

  it('keeps the alert when the last of several overlapping saves fails', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    const pause = await pauseSwitch();
    gateway.holding = true;

    await user.click(pause);
    await waitFor(() => expect(gateway.held).toHaveLength(1));
    await user.click(pause);
    await settle(gateway, 1, 'resolve');
    await settle(gateway, 2, 'reject');

    await screen.findByText('Your change was not saved and is not in effect.');
    expect(pause).toHaveProperty('checked', false);
    expect(gateway.stored.trackingPaused).toBe(true);
  });

  it('writes a failed choice together with a different one made after it', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    const pause = await pauseSwitch();
    gateway.failing.add('updateSettings');
    await user.click(pause);
    await screen.findByText('Your change was not saved and is not in effect.');

    gateway.failing.clear();
    await user.click(screen.getByRole('radio', { name: 'Ocean' }));

    await waitFor(() =>
      expect(gateway.writes).toEqual([{ ...SAVED, trackingPaused: true, palette: 'ocean' }]),
    );
  });

  it('keeps an unticked unknown app in the list, with the focus, to put it back', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    gateway.stored = { ...SAVED, privacy: { excludedApps: ['gone-app'] } };
    renderPage(gateway.client);
    await pauseSwitch();
    const row = within(excluded()).getByRole('checkbox', { name: 'gone-app' });

    await user.click(row);
    await waitFor(() => expect(gateway.stored.privacy.excludedApps).toEqual([]));

    expect(within(excluded()).getByRole('checkbox', { name: 'gone-app' })).toBe(row);
    expect(document.activeElement).toBe(row);
  });

  it('toggles from the switch text and describes the switch with its hint', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    renderPage(gateway.client);
    const pause = await pauseSwitch();

    await user.click(screen.getByText('Pause tracking'));

    await waitFor(() => expect(gateway.stored.trackingPaused).toBe(true));
    const hint = document.getElementById(pause.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toContain('Nothing is recorded');
  });

  it('restores the saved look when the page is left after a failed save', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    const { i18n, leave } = renderPage(gateway.client);
    await pauseSwitch();
    gateway.failing.add('updateSettings');
    await user.click(screen.getByRole('button', { name: 'Hebrew' }));
    await screen.findByRole('button', { name: i18n.t('settings:unsaved.discard') });

    leave();

    await waitFor(() => expect(i18n.resolvedLanguage).toBe('en'));
  });

  it.each([
    ['resolve', 'he'],
    ['reject', 'en'],
  ] as const)('decides the look when a save ends after leaving: %s', async (outcome, language) => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    const { i18n, leave, notifier } = renderPage(gateway.client);
    await pauseSwitch();
    gateway.holding = true;
    await user.click(screen.getByRole('button', { name: 'Hebrew' }));
    await waitFor(() => expect(gateway.held).toHaveLength(1));

    leave();
    await settle(gateway, 1, outcome);

    const announced = outcome === 'resolve' ? notifier.success : notifier.error;
    await waitFor(() => expect(announced).toHaveBeenCalled());
    await waitFor(() => expect(i18n.resolvedLanguage).toBe(language));
  });

  it('shows normal for every resource while no level was chosen', async () => {
    const gateway = fakeGateway();
    gateway.stored = withoutLevels(gateway.stored);
    renderPage(gateway.client);
    await pauseSwitch();

    for (const resource of RESOURCE_LABELS) {
      const choice = within(screen.getByRole('group', { name: resource }));
      expect(choice.getByRole('button', { name: 'Normal' }).getAttribute('aria-pressed')).toBe(
        'true',
      );
    }
  });

  it('writes only the picked level on top of levels chosen elsewhere', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    gateway.stored = withoutLevels(gateway.stored);
    renderPage(gateway.client);
    await pauseSwitch();

    gateway.stored = {
      ...gateway.stored,
      alertSensitivity: { ...DEFAULT_ALERT_SENSITIVITY, memory: 'low' },
    };
    const processor = within(screen.getByRole('group', { name: 'Processor' }));
    await user.click(processor.getByRole('button', { name: 'High' }));

    await waitFor(() => expect(gateway.writes).toHaveLength(1));
    expect(gateway.writes[0]?.alertSensitivity).toEqual({
      ...DEFAULT_ALERT_SENSITIVITY,
      memory: 'low',
      cpu: 'high',
    });
  });

  it('writes no levels when something else is changed', async () => {
    const user = userEvent.setup();
    const gateway = fakeGateway();
    gateway.stored = withoutLevels(gateway.stored);
    renderPage(gateway.client);

    await user.click(await pauseSwitch());

    await waitFor(() => expect(gateway.writes).toHaveLength(1));
    expect(gateway.writes[0]).not.toHaveProperty('alertSensitivity');
  });
});
