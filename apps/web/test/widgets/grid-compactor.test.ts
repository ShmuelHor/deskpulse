// biome-ignore-all lint/style/noMagicNumbers: the tests spell out grid cells and sizes

import type { LayoutWidget } from '@deskpulse/shared/layouts/layout';
import type { Compactor, Layout, LayoutItem } from 'react-grid-layout';
import { describe, expect, it } from 'vitest';

import { gridCompactor } from '../../src/widgets/grid-compactor.js';
import { dragOrder, placeWidgets } from '../../src/widgets/layout-model.js';

/** Memory ends up after CPU, leaving a gap above it that vertical compaction would fill. */
const WITH_GAP: LayoutWidget[] = [
  { id: 'network', w: 3, h: 1 },
  { id: 'active-time', w: 2, h: 1 },
  { id: 'cpu', w: 1, h: 1 },
  { id: 'memory', w: 1, h: 1 },
];
const ROW: LayoutWidget[] = [
  { id: 'cpu', w: 1, h: 1 },
  { id: 'memory', w: 1, h: 1 },
  { id: 'disk', w: 1, h: 1 },
];
const WIDE_FIRST: LayoutWidget[] = [
  { id: 'network', w: 2, h: 1 },
  { id: 'cpu', w: 1, h: 1 },
];

function items(widgets: readonly LayoutWidget[]): LayoutItem[] {
  return placeWidgets(widgets, 4).map(({ widget, x, y, w, h }) => ({
    i: widget.id,
    x,
    y,
    w,
    h,
  }));
}

function compactor(
  widgets: readonly LayoutWidget[],
  options: { resizing?: boolean } = {},
): Compactor {
  return gridCompactor({
    committed: placeWidgets(widgets, 4),
    rtl: false,
    isResizing: () => options.resizing === true,
  });
}

const held = (layout: Layout, id: string, x: number, y: number): Layout =>
  layout.map((item) => (item.i === id ? { ...item, x, y, moved: true } : item));

const cells = (layout: Layout): [string, number, number][] =>
  layout.map((item) => [item.i, item.x, item.y]);

describe('gridCompactor', () => {
  it('draws a layout with a gap exactly as the model places it', () => {
    const drawn = compactor(WITH_GAP).compact(items(WITH_GAP), 4);

    expect(cells(drawn)).toEqual([
      ['network', 0, 0],
      ['active-time', 0, 1],
      ['cpu', 2, 1],
      ['memory', 3, 1],
    ]);
  });

  it('reorders live while a tile is held over another', () => {
    const drawn = compactor(ROW).compact(held(items(ROW), 'cpu', 2, 0), 4);

    expect(cells(drawn)).toEqual([
      ['memory', 0, 0],
      ['disk', 1, 0],
      ['cpu', 2, 0],
    ]);
  });

  it('gives the same order each time the held tile stays over a cell', () => {
    const engine = compactor(WIDE_FIRST);
    const first = engine.compact(held(items(WIDE_FIRST), 'cpu', 1, 0), 4);
    const second = engine.compact(held(first, 'cpu', 1, 0), 4);

    expect(second.map((item) => item.i)).toEqual(['cpu', 'network']);
    expect(second).toEqual(first);
  });

  it('keeps the order when the library marks a resized tile as moved', () => {
    const grown = held(items(ROW), 'disk', 0, 0).map((item) =>
      item.i === 'cpu' ? { ...item, w: 2 } : item,
    );
    const drawn = compactor(ROW, { resizing: true }).compact(grown, 4);

    expect(drawn.map((item) => item.i)).toEqual(['cpu', 'memory', 'disk']);
  });

  it('mirrors the columns in a right-to-left page', () => {
    const engine = gridCompactor({
      committed: placeWidgets(ROW, 4),
      rtl: true,
      isResizing: () => false,
    });
    const mirrored = items(ROW).map((item) => ({ ...item, x: 3 - item.x }));

    expect(cells(engine.compact(held(mirrored, 'cpu', 2, 0), 4))).toEqual([
      ['memory', 3, 0],
      ['cpu', 2, 0],
      ['disk', 1, 0],
    ]);
  });
});

describe('dragOrder', () => {
  const placed = placeWidgets(ROW, 4);

  it('keeps the order while the tile is over its own place', () => {
    expect(dragOrder(placed, 'memory', { x: 1, y: 0 })).toEqual(['cpu', 'memory', 'disk']);
  });

  it('goes by reading order over an empty cell', () => {
    expect(dragOrder(placed, 'cpu', { x: 0, y: 2 })).toEqual(['memory', 'disk', 'cpu']);
  });

  it('places a tile from the drawer before the one it is held over', () => {
    expect(dragOrder(placed, 'new', { x: 1, y: 0 })).toEqual(['cpu', 'new', 'memory', 'disk']);
  });
});
