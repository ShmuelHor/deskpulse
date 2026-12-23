import { GRID_COLUMNS, type LayoutWidget } from '@deskpulse/shared/layouts/layout';
import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';

import { newWidget } from './default-layouts.js';
import {
  definitionOf,
  fitsContent,
  growToFit,
  optionsOf,
  requirementOf,
  type WidgetSize,
} from './widget-registry.js';

/** Where a widget sits on the grid, in cells counted from the start edge (the right in Hebrew). */
export interface PlacedWidget<T extends WidgetSize = LayoutWidget> {
  readonly widget: T;
  readonly x: number;
  readonly y: number;
  /** The width after the grid's column count is applied: a 4-wide tile is 2 wide in 2 columns. */
  readonly w: number;
  readonly h: number;
}

/** Which way an arrow key moves a widget. */
export type MoveDirection = 'previous' | 'next' | 'up' | 'down';

/** A widget taken out of a layout, with the place it came from, so "undo" can put it back. */
export interface RemovedWidget {
  readonly widget: LayoutWidget;
  readonly index: number;
}

function collides(
  placed: readonly Omit<PlacedWidget<WidgetSize>, 'widget'>[],
  x: number,
  y: number,
  size: WidgetSize,
): boolean {
  return placed.some(
    (other) =>
      x < other.x + other.w &&
      x + size.w > other.x &&
      y < other.y + other.h &&
      y + size.h > other.y,
  );
}

/**
 * Places widgets in order, each at the first free spot at or after the previous one in reading
 * order. A widget never lands before an earlier one, so the order is the whole layout: sorting
 * the result by row and column gives the order back, and placing that again changes nothing.
 */
export function placeWidgets<T extends WidgetSize>(
  widgets: readonly T[],
  columns: number,
): PlacedWidget<T>[] {
  const placed: PlacedWidget<T>[] = [];
  let cursor = 0;
  for (const widget of widgets) {
    const size = { w: Math.min(widget.w, columns), h: widget.h };
    let spot = cursor;
    while (
      spot % columns > columns - size.w ||
      collides(placed, spot % columns, Math.floor(spot / columns), size)
    ) {
      spot += 1;
    }
    placed.push({ widget, x: spot % columns, y: Math.floor(spot / columns), ...size });
    cursor = spot;
  }
  return placed;
}

/** The ids of the items in reading order: by row, then by column. */
export function readingOrder(items: readonly { id: string; x: number; y: number }[]): string[] {
  return items.toSorted((a, b) => a.y - b.y || a.x - b.x).map((item) => item.id);
}

/** Mirrors a column for a right-to-left page; the library only knows left-to-right. */
export function mirrorColumn(x: number, w: number, columns: number): number {
  return columns - w - x;
}

/** The widgets in a new order. Ids missing from `order` (hidden widgets) keep their place. */
export function reorder(
  widgets: readonly LayoutWidget[],
  order: readonly string[],
): LayoutWidget[] {
  const visible = new Set(order);
  const byId = new Map(widgets.map((widget) => [widget.id as string, widget]));
  const queue = order.flatMap((id) => byId.get(id) ?? []);
  return widgets.map((widget) => (visible.has(widget.id) ? (queue.shift() ?? widget) : widget));
}

function replace(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
  change: (widget: LayoutWidget) => LayoutWidget,
): LayoutWidget[] {
  return widgets.map((widget) => (widget.id === id ? change(widget) : widget));
}

/** Adds a widget at the end, or at `index` when given. A widget already there is left alone. */
export function addWidget(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
  index = widgets.length,
): LayoutWidget[] {
  if (widgets.some((widget) => widget.id === id)) {
    return [...widgets];
  }
  const fresh = newWidget(id);
  const size = growToFit(fresh, requirementOf(fresh));
  const next = [...widgets];
  next.splice(index, 0, { ...fresh, ...size });
  return next;
}

/** Takes a widget out. `removed` is undefined when it was not there. */
export function removeWidget(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
): { widgets: LayoutWidget[]; removed: RemovedWidget | undefined } {
  const index = widgets.findIndex((widget) => widget.id === id);
  const widget = widgets[index];
  if (widget === undefined) {
    return { widgets: [...widgets], removed: undefined };
  }
  return { widgets: widgets.filter((_, at) => at !== index), removed: { widget, index } };
}

/** Puts a removed widget back where it was, unless it was added again meanwhile. */
export function restoreWidget(
  widgets: readonly LayoutWidget[],
  removed: RemovedWidget,
): LayoutWidget[] {
  if (widgets.some((widget) => widget.id === removed.widget.id)) {
    return [...widgets];
  }
  const next = [...widgets];
  next.splice(Math.min(removed.index, next.length), 0, removed.widget);
  return next;
}

/** Moves a widget to a place in the order. */
export function moveWidget(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
  toIndex: number,
): LayoutWidget[] {
  const { widgets: rest, removed } = removeWidget(widgets, id);
  if (removed === undefined) {
    return rest;
  }
  rest.splice(Math.max(0, Math.min(toIndex, rest.length)), 0, removed.widget);
  return rest;
}

/** Sets a widget's size, within the grid's 1 to 4 cells. */
export function resizeWidget(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
  size: WidgetSize,
): LayoutWidget[] {
  const w = clamp(size.w, GRID_COLUMNS);
  const h = clamp(size.h, GRID_COLUMNS);
  return replace(widgets, id, (widget) => ({ ...widget, w, h }));
}

/** The widget with its view and options, grown (height first) when the new content needs more room. */
function fitted(widget: LayoutWidget): LayoutWidget {
  return { ...widget, ...growToFit(widget, requirementOf(widget)) };
}

/** Picks a view. The default view is not saved. */
export function setView(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
  view: string,
): LayoutWidget[] {
  return replace(widgets, id, (widget) => {
    const { view: _previous, ...rest } = widget;
    const isDefault = definitionOf(id).views[0] === view;
    return fitted(isDefault ? rest : { ...rest, view });
  });
}

/** Turns an option on or off. An option at its default is not saved. */
export function setOption(
  widgets: readonly LayoutWidget[],
  id: WidgetId,
  key: string,
  value: boolean,
): LayoutWidget[] {
  const option = definitionOf(id).options.find((candidate) => candidate.key === key);
  if (option === undefined) {
    return [...widgets];
  }
  return replace(widgets, id, (widget) => {
    const { options: saved, ...rest } = widget;
    const next = Object.fromEntries(Object.entries(saved ?? {}).filter(([name]) => name !== key));
    if (value !== option.initial) {
      next[key] = value;
    }
    return fitted(Object.keys(next).length === 0 ? rest : { ...rest, options: next });
  });
}

/** Whether the options of a widget have the flag on, for the menu's switches. */
export function optionValue(widget: LayoutWidget, key: string): boolean {
  return optionsOf(widget)[key] === true;
}

/** The place an arrow key moves a widget to, or undefined when it cannot move that way. */
export function moveTarget(
  placed: readonly PlacedWidget[],
  id: WidgetId,
  direction: MoveDirection,
): number | undefined {
  const index = placed.findIndex((item) => item.widget.id === id);
  const current = placed[index];
  if (current === undefined) {
    return undefined;
  }
  if (direction === 'previous') {
    return index > 0 ? index - 1 : undefined;
  }
  if (direction === 'next') {
    return index < placed.length - 1 ? index + 1 : undefined;
  }
  const row = direction === 'up' ? current.y - 1 : current.y + current.h;
  const target = placed.findIndex(
    (item) =>
      current.x >= item.x && current.x < item.x + item.w && row >= item.y && row < item.y + item.h,
  );
  return target < 0 ? undefined : target;
}

/** What becomes of a size the user asked for. */
export type ResizeDecision =
  | { readonly type: 'unchanged' }
  | { readonly type: 'refused' }
  | { readonly type: 'resize'; readonly size: WidgetSize };

/** A new saved size: nothing to do, refused when it would cut the content, or taken. */
export function decideSize(widget: LayoutWidget, size: WidgetSize): ResizeDecision {
  const w = clamp(size.w, GRID_COLUMNS);
  const h = clamp(size.h, GRID_COLUMNS);
  if (w === widget.w && h === widget.h) {
    return { type: 'unchanged' };
  }
  const shrinks = w < widget.w || h < widget.h;
  if (shrinks && !fitsContent({ w, h }, requirementOf(widget))) {
    return { type: 'refused' };
  }
  return { type: 'resize', size: { w, h } };
}

/**
 * A corner drag or Shift + arrow, which work on the drawn size. A side that stays as drawn
 * keeps its saved size, so a 4-wide tile squeezed into 2 columns stays 4 wide. It only ever
 * decides a size: a resize never reorders.
 */
export function decideResize(
  shown: PlacedWidget,
  wanted: WidgetSize,
  columns: number,
): ResizeDecision {
  const w = clamp(wanted.w, columns);
  const h = clamp(wanted.h, GRID_COLUMNS);
  return decideSize(shown.widget, {
    w: w === shown.w ? shown.widget.w : w,
    h: h === shown.h ? shown.widget.h : h,
  });
}

function clamp(cells: number, max: number): number {
  return Math.max(1, Math.min(cells, max));
}

/**
 * Where a widget dropped at a cell goes in the order: before the first widget that starts
 * after that cell in reading order.
 */
export function insertionIndex(placed: readonly PlacedWidget[], x: number, y: number): number {
  const index = placed.findIndex((item) => item.y > y || (item.y === y && item.x >= x));
  return index < 0 ? placed.length : index;
}

/**
 * The order while a tile is held over a cell. It takes the place of the tile under that cell,
 * or goes by reading order over an empty one. Measured against the layout from before the drag,
 * so the same cell always gives the same order and tiles do not swap back and forth.
 * `movedId` may be new to the layout: a tile dragged in from the add drawer.
 */
export function dragOrder(
  placed: readonly PlacedWidget[],
  movedId: string,
  cell: { readonly x: number; readonly y: number },
): string[] {
  const ids = placed.map((item): string => item.widget.id);
  const under = placed.findIndex(
    ({ x, y, w, h }) => cell.x >= x && cell.x < x + w && cell.y >= y && cell.y < y + h,
  );
  if (under >= 0 && ids[under] === movedId) {
    return ids;
  }
  const others = placed.filter((item) => item.widget.id !== movedId);
  const order = others.map((item): string => item.widget.id);
  order.splice(under >= 0 ? under : insertionIndex(others, cell.x, cell.y), 0, movedId);
  return order;
}

/** Whether two layouts show the same widgets, sizes, views and options in the same order. */
export function sameLayout(a: readonly LayoutWidget[], b: readonly LayoutWidget[]): boolean {
  return JSON.stringify(a.map(canonical)) === JSON.stringify(b.map(canonical));
}

function canonical(widget: LayoutWidget): unknown {
  const options = Object.entries(widget.options ?? {}).toSorted(([a], [b]) => a.localeCompare(b));
  return [widget.id, widget.w, widget.h, widget.view ?? null, options];
}
