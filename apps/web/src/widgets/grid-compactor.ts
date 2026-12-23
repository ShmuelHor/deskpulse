import type { Compactor, Layout, LayoutItem } from 'react-grid-layout';

import { dragOrder, mirrorColumn, type PlacedWidget, placeWidgets } from './layout-model.js';

export interface GridCompactorOptions {
  /** The layout as committed, placed in the grid's columns. */
  readonly committed: readonly PlacedWidget[];
  readonly rtl: boolean;
  /** A corner drag is under way: sizes change, the order never does. */
  readonly isResizing: () => boolean;
}

/**
 * Makes the grid library draw exactly what `placeWidgets` gives, during a drag or resize too,
 * in place of its own vertical compaction. The items it returns are in reading order, and the
 * library hands them back that way, so the array order is the current order. Only the held
 * tile (the one the library marks as moved) changes its place in it.
 */
export function gridCompactor({ committed, rtl, isResizing }: GridCompactorOptions): Compactor {
  return {
    type: null,
    // Keeps the library from pushing neighbors around before we place them ourselves.
    allowOverlap: true,
    compact(layout: Layout, columns: number): Layout {
      const column = (x: number, w: number): number => (rtl ? mirrorColumn(x, w, columns) : x);
      const held = isResizing() ? undefined : layout.find((item) => item.moved === true);
      const order =
        held === undefined
          ? layout.map((item) => item.i)
          : dragOrder(committed, held.i, { x: column(held.x, held.w), y: held.y });
      const byId = new Map(layout.map((item) => [item.i, item]));
      const ordered: LayoutItem[] = order.flatMap((id) => byId.get(id) ?? []);
      return placeWidgets(ordered, columns).map(({ widget, x, y, w, h }) => ({
        ...widget,
        x: column(x, w),
        y,
        w,
        h,
        moved: false,
      }));
    },
  };
}
