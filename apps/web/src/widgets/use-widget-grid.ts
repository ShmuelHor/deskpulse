import type { LayoutWidget } from '@deskpulse/shared/layouts/layout';
import {
  type LayoutPage,
  WIDGET_PAGES,
  type WidgetId,
} from '@deskpulse/shared/layouts/widget-catalog';
import { useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import type { GatewayClient } from '../api/gateway.js';
import { defaultLayout } from './default-layouts.js';
import type { KeyCommand } from './keyboard.js';
import {
  addWidget,
  decideResize,
  decideSize,
  moveTarget,
  moveWidget,
  placeWidgets,
  type RemovedWidget,
  type ResizeDecision,
  removeWidget,
  reorder,
  resizeWidget,
  restoreWidget,
  sameLayout,
  setOption,
  setView,
} from './layout-model.js';
import { useSaveLayout } from './mutations.js';
import { layoutQuery } from './queries.js';
import { useGridColumns } from './use-grid-columns.js';
import type { WidgetSize } from './widget-registry.js';
import type { WidgetSources } from './widget-types.js';

/** A short thing the grid tells the user, shown on screen and read out by a screen reader. */
export interface GridMessage {
  readonly kind: 'moved' | 'resized' | 'added' | 'removed' | 'wontFit';
  readonly id: WidgetId;
  readonly serial: number;
}

export interface UseWidgetGridOptions {
  readonly page: LayoutPage;
  readonly client: GatewayClient;
  readonly sources: WidgetSources;
  /** Widgets this computer cannot support (T74): hidden from the page, the defaults and the add drawer. */
  readonly unavailable?: ReadonlySet<WidgetId>;
}

const NOTHING_UNAVAILABLE: ReadonlySet<WidgetId> = new Set();

/** Everything the grid's components need: the layout, the edit session and the ways to change it. */
export interface WidgetGridController {
  readonly page: LayoutPage;
  readonly sources: WidgetSources;
  readonly columns: number;
  readonly rtl: boolean;
  readonly loadState: 'loading' | 'error' | 'ready';
  readonly retryLoad: () => void;
  readonly editing: boolean;
  readonly saving: boolean;
  /** The widgets to draw: the saved layout (or the default) and, while editing, the draft. */
  readonly widgets: readonly LayoutWidget[];
  readonly drawerOpen: boolean;
  /** The widgets the add drawer offers: on this page, not yet on it, and supported here. */
  readonly available: readonly WidgetId[];
  /** The widget the undo toast would bring back. */
  readonly removed: RemovedWidget | undefined;
  /** Counts removals, so each one gets its own full time to be undone. */
  readonly removals: number;
  readonly message: GridMessage | undefined;
  readonly startEdit: () => void;
  readonly done: () => void;
  readonly cancel: () => void;
  readonly reset: () => void;
  readonly toggleDrawer: () => void;
  /** Adds a widget before another one, or at the end. */
  readonly add: (id: WidgetId, before?: WidgetId) => void;
  readonly remove: (id: WidgetId) => void;
  readonly undoRemove: () => void;
  readonly dismissUndo: () => void;
  readonly pickView: (id: WidgetId, view: string) => void;
  readonly pickOption: (id: WidgetId, key: string, value: boolean) => void;
  readonly pickSize: (id: WidgetId, size: WidgetSize) => void;
  /** A drag ended: the new reading order of the shown widgets. */
  readonly commitOrder: (order: readonly string[]) => void;
  /** A corner drag ended at this drawn size. The order is left alone. */
  readonly commitResize: (id: WidgetId, drawn: WidgetSize) => ResizeDecision['type'];
  readonly runKey: (id: WidgetId, command: KeyCommand) => void;
}

/**
 * The state of one page's widget grid: the saved layout (or the page's default), and while
 * editing a draft that "done" saves and "cancel" throws away (SPEC §6.2).
 * Pass the result to `WidgetGrid` and `WidgetEditControls`.
 */
export function useWidgetGrid({
  page,
  client,
  sources,
  unavailable = NOTHING_UNAVAILABLE,
}: UseWidgetGridOptions): WidgetGridController {
  const columns = useGridColumns();
  const rtl = useTheme().direction === 'rtl';
  const saved = useQuery(layoutQuery(client, page));
  const save = useSaveLayout(client, page, unavailable);
  const [draft, setDraft] = useState<readonly LayoutWidget[] | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [removed, setRemoved] = useState<RemovedWidget | undefined>(undefined);
  const [removals, setRemovals] = useState(0);
  const [message, setMessage] = useState<GridMessage | undefined>(undefined);
  const editing = draft !== undefined;

  const defaults = useMemo(() => defaultLayout(page, unavailable).widgets, [page, unavailable]);
  const stored = saved.data === null || saved.data === undefined ? defaults : saved.data.widgets;
  const widgets = draft ?? stored;
  const shown = useMemo(
    () => widgets.filter((widget) => isShown(widget.id, sources, unavailable)),
    [widgets, sources, unavailable],
  );
  const placed = useMemo(() => placeWidgets(shown, columns), [shown, columns]);

  const available = useMemo(() => {
    const onPage = widgets.map((widget) => widget.id as string);
    return (Object.keys(WIDGET_PAGES) as WidgetId[]).filter(
      (id) =>
        (WIDGET_PAGES[id] as readonly string[]).includes(page) &&
        !onPage.includes(id) &&
        isShown(id, sources, unavailable),
    );
  }, [widgets, page, sources, unavailable]);

  const notify = useCallback((kind: GridMessage['kind'], id: WidgetId): void => {
    setMessage((previous) => ({ kind, id, serial: (previous?.serial ?? 0) + 1 }));
  }, []);

  const change = useCallback(
    (update: (current: readonly LayoutWidget[]) => LayoutWidget[]): void => {
      // What changed during a save would be dropped when it succeeds.
      if (save.isPending) {
        return;
      }
      setDraft((current) => (current === undefined ? current : update(current)));
    },
    [save.isPending],
  );

  const startEdit = useCallback((): void => {
    setDraft(stored);
    setDrawerOpen(false);
    setRemoved(undefined);
  }, [stored]);

  const leave = useCallback((): void => {
    setDraft(undefined);
    setDrawerOpen(false);
    setRemoved(undefined);
  }, []);

  const done = useCallback((): void => {
    if (draft === undefined) {
      return;
    }
    if (sameLayout(draft, stored)) {
      leave();
      return;
    }
    save.mutate(draft, { onSuccess: leave });
  }, [draft, stored, save, leave]);

  const applyResize = useCallback(
    (id: WidgetId, decision: ResizeDecision): ResizeDecision['type'] => {
      if (decision.type === 'refused') {
        notify('wontFit', id);
      } else if (decision.type === 'resize') {
        change((list) => resizeWidget(list, id, decision.size));
        notify('resized', id);
      }
      return decision.type;
    },
    [change, notify],
  );

  const commitResize = useCallback(
    (id: WidgetId, drawn: WidgetSize): ResizeDecision['type'] => {
      const item = placed.find((candidate) => candidate.widget.id === id);
      return item === undefined ? 'unchanged' : applyResize(id, decideResize(item, drawn, columns));
    },
    [placed, columns, applyResize],
  );

  const runKey = useCallback(
    (id: WidgetId, command: KeyCommand): void => {
      if (command.type === 'remove') {
        const result = removeWidget(widgets, id);
        change(() => result.widgets);
        setRemoved(result.removed);
        setRemovals((count) => count + 1);
        notify('removed', id);
        return;
      }
      if (command.type === 'move') {
        const target = moveTarget(placed, id, command.direction);
        if (target === undefined) {
          return;
        }
        const targetId = placed[target]?.widget.id;
        change((list) =>
          moveWidget(
            list,
            id,
            list.findIndex((item) => item.id === targetId),
          ),
        );
        notify('moved', id);
        return;
      }
      if (command.type === 'resize') {
        const current = placed.find((item) => item.widget.id === id);
        if (current !== undefined) {
          commitResize(id, { w: current.w + command.dw, h: current.h + command.dh });
        }
      }
    },
    [widgets, placed, change, notify, commitResize],
  );

  return {
    page,
    sources,
    columns,
    rtl,
    loadState: loadStateOf(saved),
    retryLoad: (): void => void saved.refetch(),
    editing,
    saving: save.isPending,
    widgets: shown,
    drawerOpen,
    available,
    removed,
    removals,
    message,
    startEdit,
    done,
    cancel: (): void => {
      if (!save.isPending) {
        leave();
      }
    },
    reset: (): void => {
      change(() => [...defaults]);
      setRemoved(undefined);
    },
    toggleDrawer: (): void => setDrawerOpen((open) => !open),
    add: (id, before): void => {
      change((list) => {
        const at = list.findIndex((item) => item.id === before);
        return addWidget(list, id, at < 0 ? undefined : at);
      });
      notify('added', id);
    },
    remove: (id): void => runKey(id, { type: 'remove' }),
    undoRemove: (): void => {
      if (removed !== undefined) {
        change((list) => restoreWidget(list, removed));
        setRemoved(undefined);
      }
    },
    dismissUndo: (): void => setRemoved(undefined),
    pickView: (id, view): void => change((list) => setView(list, id, view)),
    pickOption: (id, key, value): void => change((list) => setOption(list, id, key, value)),
    pickSize: (id, size): void => {
      const current = widgets.find((widget) => widget.id === id);
      if (current !== undefined) {
        applyResize(id, decideSize(current, size));
      }
    },
    commitOrder: (order): void => change((list) => reorder(list, order)),
    commitResize,
    runKey,
  };
}

function isShown(
  id: WidgetId,
  sources: WidgetSources,
  unavailable: ReadonlySet<WidgetId>,
): boolean {
  return sources[id] !== undefined && !unavailable.has(id);
}

/** A failed background refetch keeps the layout already here, so the page stays up. */
function loadStateOf({
  data,
  isError,
}: {
  readonly data: unknown;
  readonly isError: boolean;
}): 'loading' | 'error' | 'ready' {
  if (data !== undefined) {
    return 'ready';
  }
  return isError ? 'error' : 'loading';
}
