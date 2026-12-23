const TILE_ROW_PX = 150;
const TILE_GAP_PX = 14;
/** The tile's padding and its title line. */
const TILE_CHROME_PX = 52;

export const ROW_PX = 28;
export const COMPACT_ROW_PX = 22;

/** How many list rows a tile of this height shows without cutting one (DESIGN §6). */
export function rowsThatFit(tileRows: number, rowPx: number): number {
  const body = tileRows * TILE_ROW_PX + (tileRows - 1) * TILE_GAP_PX - TILE_CHROME_PX;
  return Math.floor(body / rowPx);
}
