// @vitest-environment happy-dom
// biome-ignore-all lint/style/noMagicNumbers: the tests spell out grid cells and sizes

import type { Layout } from '@deskpulse/shared/layouts/layout';
import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GatewayClient } from '../../src/api/gateway.js';
import { createQueryClient } from '../../src/app/query-client.js';
import { bundledResources } from '../../src/i18n/bundled.js';
import { createI18n } from '../../src/i18n/i18n.js';
import type { Language } from '../../src/i18n/languages.js';
import { useWidgetGrid } from '../../src/widgets/use-widget-grid.js';
import { WidgetEditControls } from '../../src/widgets/widget-edit-controls.js';
import { WidgetGrid } from '../../src/widgets/widget-grid.js';
import type { WidgetSources } from '../../src/widgets/widget-types.js';
import { fakeNotifier } from '../support/fake-notifier.js';
import { renderWithTheme } from '../support/render-with-theme.js';

/** The query client retries a failed read once, after a second. */
const RETRY_TIMEOUT_MS = 5000;
const CONTROL_DEFAULT: WidgetId[] = [
  'cpu',
  'memory',
  'disk',
  'battery',
  'load-today',
  'needs-attention',
  'active-time',
  'network',
  'focus',
];

function readySources(ids: readonly WidgetId[]): WidgetSources {
  return Object.fromEntries(
    ids.map((id) => [
      id,
      {
        status: 'ready',
        render: ({ view, size }: { view: string | undefined; size: { w: number; h: number } }) => (
          <p>{`body ${id} ${view ?? 'plain'} ${size.w}x${size.h}`}</p>
        ),
      },
    ]),
  );
}

interface Harness {
  readonly request: ReturnType<typeof vi.fn>;
  readonly queryClient: QueryClient;
}

function Page({
  client,
  sources,
  unavailable,
}: {
  client: GatewayClient;
  sources: WidgetSources;
  unavailable?: ReadonlySet<WidgetId>;
}): React.JSX.Element {
  const grid = useWidgetGrid({
    page: 'control',
    client,
    sources,
    ...(unavailable === undefined ? {} : { unavailable }),
  });
  return (
    <>
      <WidgetEditControls grid={grid} />
      <WidgetGrid grid={grid} />
    </>
  );
}

function render(
  options: {
    saved?: Layout | null | Error;
    sources?: WidgetSources;
    unavailable?: ReadonlySet<WidgetId>;
    language?: Language;
  } = {},
): Harness {
  const {
    saved = null,
    sources = readySources(CONTROL_DEFAULT),
    unavailable,
    language = 'en',
  } = options;
  const request = vi.fn((name: string, input?: { body?: Layout }) => {
    if (name === 'getLayout') {
      return saved instanceof Error ? Promise.reject(saved) : Promise.resolve(saved);
    }
    if (name === 'saveLayout') {
      return Promise.resolve(input?.body);
    }
    return Promise.resolve(undefined);
  });
  const client = { request } as unknown as GatewayClient;
  const queryClient = createQueryClient(fakeNotifier());
  const i18n = createI18n(bundledResources, document.createElement('html'));
  void i18n.changeLanguage(language);
  renderWithTheme(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <Page
          client={client}
          sources={sources}
          {...(unavailable === undefined ? {} : { unavailable })}
        />
      </QueryClientProvider>
    </I18nextProvider>,
    language,
  );
  return { request, queryClient };
}

function saveBody(request: ReturnType<typeof vi.fn>): Layout | undefined {
  const call = request.mock.calls.find(([name]) => name === 'saveLayout');
  return (call?.[1] as { body: Layout } | undefined)?.body;
}

async function editMode(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit layout' }));
  return user;
}

/** A Hebrew string of the widgets namespace, so the test file itself stays English. */
function hebrew(key: string): string {
  const i18n = createI18n(bundledResources, document.createElement('html'));
  void i18n.changeLanguage('he');
  return i18n.t(key, { ns: 'widgets' });
}

const SMALL_WIDTH_PX = 900;

/** happy-dom has no real window size, so the column query is answered for it. */
function stubWindowWidth(width: number): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/min-width:(\d+)px/.exec(query)?.[1] ?? 0),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }));
}

const tile = (name: string): HTMLElement => screen.getByRole('region', { name });
const titles = (): string[] =>
  screen.getAllByRole('region').map((element) => element.getAttribute('aria-label') ?? '');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('WidgetGrid reading', () => {
  it('shows the default layout when the page was never arranged', async () => {
    render({ saved: null });

    expect(await screen.findByText('body cpu ring 1x1')).toBeTruthy();
    expect(titles()).toEqual([
      'CPU',
      'Memory',
      'Disk',
      'Battery',
      'Load today',
      'Needs attention',
      'Active time today',
      'Network',
      'Focus',
    ]);
  });

  it('shows a saved layout in its order, with its view and size', async () => {
    render({
      saved: {
        version: 1,
        widgets: [
          { id: 'memory', w: 2, h: 1, view: 'line' },
          { id: 'cpu', w: 1, h: 1 },
        ],
      },
    });

    expect(await screen.findByText('body memory line 2x1')).toBeTruthy();
    expect(titles()).toEqual(['Memory', 'CPU']);
  });

  it('hides a widget the computer cannot support', async () => {
    render({ unavailable: new Set<WidgetId>(['battery']) });

    await screen.findByText('body cpu ring 1x1');
    expect(titles()).not.toContain('Battery');
  });

  it('hides a title the user switched off', async () => {
    render({
      saved: { version: 1, widgets: [{ id: 'cpu', w: 1, h: 1, options: { title: false } }] },
    });

    await screen.findByText('body cpu ring 1x1');
    expect(within(tile('CPU')).queryByText('CPU')).toBeNull();
  });

  it('draws a skeleton for a loading widget and an error with retry for a failed one', async () => {
    const retry = vi.fn();
    render({
      saved: {
        version: 1,
        widgets: [
          { id: 'cpu', w: 1, h: 1 },
          { id: 'memory', w: 1, h: 1 },
        ],
      },
      sources: {
        cpu: { status: 'loading' },
        memory: { status: 'error', onRetry: retry },
      },
    });

    expect((await screen.findByRole('alert')).textContent).toContain('Memory could not be loaded.');
    expect(screen.getByRole('status', { name: 'Loading CPU' })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('brings the grid back with a retry when the layout cannot be loaded', async () => {
    const { request } = render({ saved: new Error('down') });
    const failure = await screen.findByText(
      'The page layout could not be loaded.',
      {},
      { timeout: RETRY_TIMEOUT_MS },
    );
    const container = failure.closest('[role="alert"]')?.parentElement;
    request.mockImplementation(() => Promise.resolve(null));

    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('body cpu ring 1x1')).toBeTruthy();
    // The same element stays measured, so the grid does not come back with no width.
    expect(container?.contains(tile('CPU'))).toBe(true);
  });

  it('keeps the grid and the draft when a background refetch fails', async () => {
    const { request, queryClient } = render();
    const user = await editMode();
    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    request.mockImplementation(() => Promise.reject(new Error('down')));

    await queryClient.refetchQueries();

    expect(screen.queryByText('The page layout could not be loaded.')).toBeNull();
    expect(titles()).toContain('CPU');
    expect(titles()).not.toContain('Memory');
  });

  it('draws a layout with a gap as the model places it', async () => {
    render({
      saved: {
        version: 1,
        widgets: [
          { id: 'network', w: 3, h: 1 },
          { id: 'active-time', w: 2, h: 1 },
          { id: 'cpu', w: 1, h: 1 },
          { id: 'memory', w: 1, h: 1 },
        ],
      },
    });

    await screen.findByText('body memory ring 1x1');
    const rowOf = (name: string): string | undefined =>
      tile(name).parentElement?.style.transform.split(',')[1];
    await waitFor(() => expect(rowOf('Memory')).toBe(rowOf('CPU')));
    expect(rowOf('Memory')).not.toBe(rowOf('Network'));
  });

  it('does not show a widget the page has no body for', async () => {
    render({ sources: readySources(['cpu']) });

    await screen.findByText('body cpu ring 1x1');
    expect(titles()).toEqual(['CPU']);
  });
});

describe('WidgetGrid editing', () => {
  it('removes a widget, saves without it on done, and offers undo meanwhile', async () => {
    const { request } = render();
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    expect(await screen.findByText('Memory was removed')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets.map((widget) => widget.id)).not.toContain('memory');
  });

  it('puts a removed widget back in its place with undo', async () => {
    render();
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(titles().slice(0, 3)).toEqual(['CPU', 'Memory', 'Disk']);
  });

  it('gives a second removal its own full five seconds of undo', async () => {
    render();
    await screen.findByText('body cpu ring 1x1');
    await editMode();
    vi.useFakeTimers();
    const press = (name: string): void => {
      fireEvent.click(screen.getByRole('button', { name }));
    };
    const wait = (ms: number): Promise<unknown> => act(() => vi.advanceTimersByTimeAsync(ms));

    press('Remove CPU');
    await wait(4000);
    press('Remove Memory');
    await wait(4000);

    expect(screen.getByText('Memory was removed')).toBeTruthy();
  });

  it('drops the undo offer on reset', async () => {
    render();
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    await user.click(screen.getByRole('button', { name: 'Reset to default' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
  });

  it('leaves the saved layout alone on cancel', async () => {
    const { request } = render();
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(titles()).toContain('Memory');
    expect(request.mock.calls.map(([name]) => name)).not.toContain('saveLayout');
  });

  it('keeps the draft and edit mode when the save fails', async () => {
    const { request } = render();
    const user = await editMode();
    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    request.mockImplementation(() => Promise.reject(new Error('down')));

    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
    expect(titles()).not.toContain('Memory');
  });

  it('takes no changes while the save is under way', async () => {
    const { request } = render();
    const user = await editMode();
    await user.click(screen.getByRole('button', { name: 'Remove Memory' }));
    request.mockImplementation(() => new Promise(() => undefined));

    await user.click(screen.getByRole('button', { name: 'Done' }));

    for (const name of ['Reset to default', 'Cancel', 'Add', 'Done']) {
      expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true);
    }
    expect(tile('CPU').closest('[inert]')).toBeTruthy();
    fireEvent.keyDown(tile('CPU'), { key: 'Delete' });
    expect(titles()).toContain('CPU');
  });

  it('draws grid guides only in edit mode, hidden from assistive technology', async () => {
    render();
    await screen.findByText('body cpu ring 1x1');
    expect(screen.queryByTestId('grid-guides')).toBeNull();

    await editMode();

    expect(screen.getByTestId('grid-guides').getAttribute('aria-hidden')).toBe('true');
  });

  it('has resize corners in edit mode only', async () => {
    render();
    await screen.findByText('body cpu ring 1x1');
    const corners = (): number => document.querySelectorAll('.react-resizable-handle').length;

    expect(corners()).toBe(0);

    const user = await editMode();
    expect(corners()).toBe(CONTROL_DEFAULT.length);

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(corners()).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Edit layout' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(corners()).toBe(0);
  });

  it('does not save when nothing changed', async () => {
    const { request } = render();
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Done' }));

    expect(request.mock.calls.map(([name]) => name)).toEqual(['getLayout']);
    expect(screen.getByRole('button', { name: 'Edit layout' })).toBeTruthy();
  });

  it('deletes the saved layout when the arrangement is the default again', async () => {
    const { request } = render({
      saved: { version: 1, widgets: [{ id: 'cpu', w: 1, h: 1 }] },
    });
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Reset to default' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('resetLayout', { params: { page: 'control' } }),
    );
    expect(titles()).toHaveLength(CONTROL_DEFAULT.length);
  });

  it('adds a widget from the drawer, offering only what fits the page and is not there', async () => {
    const { request } = render({
      saved: { version: 1, widgets: [{ id: 'cpu', w: 1, h: 1 }] },
      sources: readySources([...CONTROL_DEFAULT, 'docker', 'processes']),
    });
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.queryByRole('button', { name: 'Add Processes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add CPU' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add Docker' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets).toEqual([
      { id: 'cpu', w: 1, h: 1 },
      { id: 'docker', w: 2, h: 2 },
    ]);
  });

  it('keeps unavailable widgets out of the drawer', async () => {
    render({
      saved: { version: 1, widgets: [{ id: 'cpu', w: 1, h: 1 }] },
      unavailable: new Set<WidgetId>(['battery']),
    });
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.queryByRole('button', { name: 'Add Battery' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add Memory' })).toBeTruthy();
  });

  it('changes a view in the ⋯ menu and grows the widget when the view needs room', async () => {
    const { request } = render({
      saved: { version: 1, widgets: [{ id: 'cpu', w: 1, h: 1 }] },
    });
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Options for CPU' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bars' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets).toEqual([{ id: 'cpu', w: 1, h: 2, view: 'bars' }]);
  });

  it('refuses a size preset that would cut the content', async () => {
    const { request } = render({
      saved: { version: 1, widgets: [{ id: 'needs-attention', w: 2, h: 2 }] },
    });
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Options for Needs attention' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Small' }));

    expect(
      (await screen.findAllByText("Needs attention: the content won't fit")).length,
    ).toBeGreaterThan(0);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(request.mock.calls.map(([name]) => name)).not.toContain('saveLayout');
  });

  it('saves an option only when it differs from the default', async () => {
    const { request } = render({
      saved: { version: 1, widgets: [{ id: 'docker', w: 2, h: 2 }] },
      sources: readySources(['docker']),
    });
    const user = await editMode();

    await user.click(screen.getByRole('button', { name: 'Options for Docker' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('switch', { name: 'Compact view' }),
    );
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets).toEqual([
      { id: 'docker', w: 2, h: 2, options: { compact: true } },
    ]);
  });

  it('has no edit controls on a tile outside edit mode', async () => {
    render();

    await screen.findByText('body cpu ring 1x1');
    expect(screen.queryByRole('button', { name: 'Options for CPU' })).toBeNull();
  });
});

describe('WidgetGrid in 2 columns', () => {
  async function pressInSmallWindow(
    saved: Layout,
    keys: string,
  ): Promise<{ request: Harness['request']; said: string }> {
    stubWindowWidth(SMALL_WIDTH_PX);
    const { request } = render({ saved, sources: readySources(['cpu']) });
    const user = await editMode();
    tile('CPU').focus();
    await user.keyboard(keys);
    const said = screen.getByRole('status', { hidden: true }).textContent ?? '';
    await user.click(screen.getByRole('button', { name: 'Done' }));
    return { request, said };
  }

  const wide: Layout = { version: 1, widgets: [{ id: 'cpu', w: 4, h: 1 }] };

  it('shrinks from the drawn width, so the tile visibly changes', async () => {
    const { request, said } = await pressInSmallWindow(wide, '{Shift>}{ArrowLeft}{/Shift}');

    expect(said).toBe('CPU resized');
    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets).toEqual([{ id: 'cpu', w: 1, h: 1 }]);
  });

  it('keeps the saved width and says nothing when the row is already full', async () => {
    const { request, said } = await pressInSmallWindow(wide, '{Shift>}{ArrowRight}{/Shift}');

    expect(said).toBe('');
    expect(request.mock.calls.map(([name]) => name)).not.toContain('saveLayout');
  });
});

describe('WidgetGrid keyboard', () => {
  const widgets = [
    { id: 'cpu', w: 1, h: 1 },
    { id: 'memory', w: 1, h: 1 },
    { id: 'docker', w: 2, h: 2 },
  ] as const;

  const sources = readySources(['cpu', 'memory', 'docker']);

  async function focusTile(name: string): Promise<ReturnType<typeof userEvent.setup>> {
    const user = await editMode();
    tile(name).focus();
    return user;
  }

  async function savedOrder(request: ReturnType<typeof vi.fn>): Promise<string[]> {
    await userEvent.setup().click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(saveBody(request)).toBeDefined());
    return saveBody(request)?.widgets.map((widget) => widget.id) ?? [];
  }

  it('moves a widget with the arrow keys and says so', async () => {
    const { request } = render({ saved: { version: 1, widgets: [...widgets] }, sources });
    const user = await focusTile('CPU');

    await user.keyboard('{ArrowRight}');

    expect(screen.getByRole('status', { hidden: true }).textContent).toBe('CPU moved');
    expect(await savedOrder(request)).toEqual(['memory', 'cpu', 'docker']);
  });

  it('mirrors the arrows in Hebrew', async () => {
    const { request } = render({
      saved: { version: 1, widgets: [...widgets] },
      sources,
      language: 'he',
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: hebrew('edit.start') }));
    screen.getByRole('region', { name: hebrew('names.cpu') }).focus();

    await user.keyboard('{ArrowLeft}');
    await user.click(screen.getByRole('button', { name: hebrew('edit.done') }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets.map((widget) => widget.id)).toEqual([
      'memory',
      'cpu',
      'docker',
    ]);
  });

  it('removes with Delete', async () => {
    const { request } = render({ saved: { version: 1, widgets: [...widgets] }, sources });
    const user = await focusTile('Memory');

    await user.keyboard('{Delete}');

    expect(await savedOrder(request)).toEqual(['cpu', 'docker']);
  });

  it('resizes with Shift and the arrows', async () => {
    const { request } = render({ saved: { version: 1, widgets: [...widgets] }, sources });
    const user = await focusTile('CPU');

    await user.keyboard('{Shift>}{ArrowRight}{ArrowDown}{/Shift}');
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(saveBody(request)).toBeDefined());
    expect(saveBody(request)?.widgets[0]).toEqual({ id: 'cpu', w: 2, h: 2 });
  });

  it('snaps back a keyboard resize that would cut the content', async () => {
    render({ saved: { version: 1, widgets: [...widgets] }, sources });
    const user = await focusTile('Docker');

    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');

    expect(screen.getByRole('status', { hidden: true }).textContent).toBe(
      "Docker: the content won't fit",
    );
    expect(screen.getByText('body docker plain 2x2')).toBeTruthy();
  });

  it('opens the options with Enter and closes them with Escape', async () => {
    render({ saved: { version: 1, widgets: [...widgets] }, sources });
    const user = await focusTile('CPU');

    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', { name: 'Options for CPU' })).toBeTruthy();
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('leaves keys alone when no tile is being edited', async () => {
    render({ saved: { version: 1, widgets: [...widgets] }, sources });
    await screen.findByText('body cpu ring 1x1');

    fireEvent.keyDown(tile('CPU'), { key: 'Delete' });

    expect(titles()).toContain('CPU');
  });
});
