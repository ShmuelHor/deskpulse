import useMediaQuery from '@mui/material/useMediaQuery';

/** Windows narrower than this start with the icon rail and a 2-column grid (docs/DESIGN.md §6). */
export const SMALL_WINDOW_PX = 1100;

/** The media query that matches a small window; also usable from `sx` as a key. */
export const SMALL_WINDOW_QUERY = `(max-width: ${SMALL_WINDOW_PX - 1}px)`;

/** Whether the window is narrower than `SMALL_WINDOW_PX`, kept current as it is resized. */
export function useIsSmallWindow(): boolean {
  return useMediaQuery(SMALL_WINDOW_QUERY, { noSsr: true });
}
