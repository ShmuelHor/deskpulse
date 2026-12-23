// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { ShellBanners } from '../../src/app/shell-banners.js';
import { bundledResources } from '../../src/i18n/bundled.js';
import { createI18n } from '../../src/i18n/i18n.js';
import { renderWithTheme } from '../support/render-with-theme.js';

const DATA_TIME_MS = new Date('2026-01-05T14:20:00Z').getTime();

function renderBanners(client: QueryClient): ReturnType<typeof createI18n> {
  const i18n = createI18n(bundledResources, document.createElement('html'));
  renderWithTheme(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <ShellBanners />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return i18n;
}

/** Runs a query with a subscriber, as a page on screen does. */
async function runOnScreen(client: QueryClient, queryFn: () => Promise<string>): Promise<void> {
  await act(async () => {
    const observer = new QueryObserver(client, { queryKey: ['down'], queryFn, retry: false });
    observer.subscribe(() => undefined);
    await client.fetchQuery({ queryKey: ['down'], queryFn, retry: false }).catch(() => undefined);
  });
}

afterEach(cleanup);

describe('ShellBanners', () => {
  it('shows nothing while the services answer', () => {
    renderBanners(new QueryClient());

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('appears when a request fails for lack of an answer, and says what data is on screen', async () => {
    const client = new QueryClient();
    client.setQueryData(['ok'], 'data', { updatedAt: DATA_TIME_MS });
    new QueryObserver(client, {
      queryKey: ['ok'],
      queryFn: () => 'data',
      staleTime: Number.POSITIVE_INFINITY,
    }).subscribe(() => undefined);
    const i18n = renderBanners(client);

    await runOnScreen(client, () => Promise.reject(new TypeError('Failed to fetch')));

    const banner = await screen.findByRole('status');
    expect(banner.textContent).toContain(i18n.t('offline.title', { ns: 'shell', lng: 'he' }));
    expect(banner.textContent).toMatch(/\d{1,2}:\d{2}/u);
  });

  it('retries the failed requests from the button', async () => {
    const user = userEvent.setup();
    const client = new QueryClient();
    let answering = false;
    const queryFn = (): Promise<string> =>
      answering ? Promise.resolve('back') : Promise.reject(new TypeError('Failed to fetch'));
    const i18n = renderBanners(client);
    await runOnScreen(client, queryFn);
    answering = true;

    await user.click(
      await screen.findByRole('button', {
        name: i18n.t('offline.retry', { ns: 'shell', lng: 'he' }),
      }),
    );

    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(client.getQueryData(['down'])).toBe('back');
  });

  it('stays, with the button focused and busy, while a retry is in flight', async () => {
    const user = userEvent.setup();
    const client = new QueryClient();
    let fail: ((error: Error) => void) | undefined;
    let calls = 0;
    const queryFn = (): Promise<string> => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new TypeError('Failed to fetch'))
        : new Promise((_resolve, reject) => {
            fail = reject;
          });
    };
    const i18n = renderBanners(client);
    await runOnScreen(client, queryFn);
    const button = await screen.findByRole('button', {
      name: i18n.t('offline.retry', { ns: 'shell', lng: 'he' }),
    });

    await user.click(button);
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
    await user.click(button);

    expect(calls).toBe(2);
    expect(document.activeElement).toBe(button);
    await act(async () => fail?.(new TypeError('Failed to fetch')));
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
    expect(document.activeElement).toBe(button);
  });
});
