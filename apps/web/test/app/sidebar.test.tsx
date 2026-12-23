// @vitest-environment happy-dom
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { i18n } from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GatewayClient } from '../../src/api/gateway.js';
import { createQueryClient } from '../../src/app/query-client.js';
import { SMALL_WINDOW_PX } from '../../src/app/small-window.js';
import { bundledResources } from '../../src/i18n/bundled.js';
import { createI18n } from '../../src/i18n/i18n.js';
import { createNotifier } from '../../src/notify/notifier.js';
import { pageRoutes } from '../../src/router/pages.js';
import { renderRouter } from '../support/render-router.js';

const WIDE_PX = 1440;
const SMALL_PX = 900;
const client = { request: () => new Promise(() => undefined) } as unknown as GatewayClient;

/**
 * happy-dom has no layout, so the window width is whatever the test says it is.
 * The returned function resizes the window and tells the media query listeners.
 */
function setWindowWidth(initial: number): (width: number) => void {
  let width = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    'matchMedia',
    (query: string): MediaQueryList =>
      ({
        get matches(): boolean {
          return width < SMALL_WINDOW_PX && query.includes('max-width');
        },
        media: query,
        addListener: (listener: () => void) => listeners.add(listener),
        removeListener: (listener: () => void) => listeners.delete(listener),
        addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      }) as unknown as MediaQueryList,
  );
  return (next: number): void => {
    width = next;
    for (const listener of listeners) {
      listener();
    }
  };
}

function renderApp(path = '/'): i18n {
  const instance = createI18n(bundledResources, document.documentElement);
  renderRouter({
    pages: pageRoutes,
    path,
    queryClient: createQueryClient(createNotifier(instance)),
    client,
    i18n: instance,
  });
  return instance;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('sidebar', () => {
  it('shows the brand name and the page labels in a wide window', async () => {
    setWindowWidth(WIDE_PX);
    const instance = renderApp();

    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('Desk')).toBeDefined();
    const nav = screen.getByRole('navigation', { name: instance.t('nav.label') });
    expect(within(nav).getByText(instance.t('title', { ns: 'time' }))).toBeDefined();
  });

  it('starts as the icon rail, with no labels, in a small window', async () => {
    setWindowWidth(SMALL_PX);
    const instance = renderApp();

    const toggle = await screen.findByRole('button', {
      name: instance.t('expand', { ns: 'shell' }),
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Desk')).toBeNull();
    // The label is still the accessible name of each icon.
    expect(screen.getByRole('link', { name: instance.t('title', { ns: 'time' }) })).toBeDefined();
  });

  it('collapses to the rail and expands again with the toggle', async () => {
    setWindowWidth(WIDE_PX);
    const user = userEvent.setup();
    const instance = renderApp();

    await user.click(
      await screen.findByRole('button', { name: instance.t('collapse', { ns: 'shell' }) }),
    );
    expect(screen.queryByText('Desk')).toBeNull();

    await user.click(screen.getByRole('button', { name: instance.t('expand', { ns: 'shell' }) }));
    expect(screen.getByText('Desk')).toBeDefined();
  });

  it('keeps the choice made with the toggle until the window crosses 1100px', async () => {
    const resize = setWindowWidth(WIDE_PX);
    const user = userEvent.setup();
    const instance = renderApp();
    const name = (key: 'collapse' | 'expand'): string => instance.t(key, { ns: 'shell' });
    await user.click(await screen.findByRole('button', { name: name('collapse') }));

    act(() => resize(SMALL_WINDOW_PX));
    expect(screen.getByRole('button', { name: name('expand') })).toBeDefined();

    act(() => resize(SMALL_PX));
    await user.click(screen.getByRole('button', { name: name('expand') }));
    expect(screen.getByText('Desk')).toBeDefined();

    act(() => resize(WIDE_PX));
    expect(screen.getByRole('button', { name: name('collapse') })).toBeDefined();
    act(() => resize(SMALL_PX));
    expect(screen.getByRole('button', { name: name('expand') })).toBeDefined();
  });

  it('shows the page name in a tooltip on an icon of the rail', async () => {
    setWindowWidth(SMALL_PX);
    const user = userEvent.setup();
    const instance = renderApp();
    const label = instance.t('title', { ns: 'processes' });

    await user.hover(await screen.findByRole('link', { name: label }));

    expect((await screen.findByRole('tooltip')).textContent).toBe(label);
  });

  it.each([
    ['he', 'left'],
    ['en', 'right'],
  ])('opens the tooltips toward the content in %s', async (language, side) => {
    setWindowWidth(WIDE_PX);
    const user = userEvent.setup();
    const instance = renderApp();
    await act(() => instance.changeLanguage(language));

    await user.hover(
      await screen.findByRole('button', { name: instance.t('collapse', { ns: 'shell' }) }),
    );

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.getAttribute('data-popper-placement')).toBe(side);
  });

  it('puts Settings after the main pages, under a divider', async () => {
    setWindowWidth(WIDE_PX);
    const instance = renderApp();

    await screen.findByRole('heading', { level: 1 });
    const nav = screen.getByRole('navigation', { name: instance.t('nav.label') });
    const lists = within(nav).getAllByRole('list');
    expect(lists).toHaveLength(2);
    expect(within(lists[1] as HTMLElement).getAllByRole('link')).toHaveLength(1);
    expect(
      within(lists[1] as HTMLElement).getByRole('link', {
        name: instance.t('title', { ns: 'settings' }),
      }),
    ).toBeDefined();
  });
});
