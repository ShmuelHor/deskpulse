import { GRID_COLUMNS } from '@deskpulse/shared/layouts/layout';
import useMediaQuery from '@mui/material/useMediaQuery';

/** Under this window width the sidebar is the icon rail and the grid has 2 columns (DESIGN §6). */
export const SMALL_WINDOW_PX = 1100;
export const SMALL_WINDOW_COLUMNS = 2;

/** The grid's column count for the current window: 4, or 2 in a small window. */
export function useGridColumns(): number {
  const wide = useMediaQuery(`(min-width:${SMALL_WINDOW_PX}px)`, { noSsr: true });
  return wide ? GRID_COLUMNS : SMALL_WINDOW_COLUMNS;
}
