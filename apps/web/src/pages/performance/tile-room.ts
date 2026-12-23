import type { WidgetSize } from '../../widgets/widget-registry.js';

// The grid's cell geometry (DESIGN §6) and the tile's frame. The engine does not publish
// them, and a body needs them to know how many rows it can show without cutting one.
const CELL_HEIGHT_PX = 150;
const CELL_GAP_PX = 14;
const PADDING_AND_TITLE_PX = 54;

/** How many rows of `rowPx` fit under `takenPx` of other content in a tile of this size. */
export function rowsThatFit(size: WidgetSize, takenPx: number, rowPx: number): number {
  const body = size.h * CELL_HEIGHT_PX + (size.h - 1) * CELL_GAP_PX - PADDING_AND_TITLE_PX;
  return Math.max(1, Math.floor((body - takenPx) / rowPx));
}
