import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import { useTranslation } from 'react-i18next';

import { SMALL_WINDOW_QUERY } from './small-window.js';

const HEADER_HEIGHT_PX = 38;
const TITLE_WIDTH_PX = 110;
const CONTROL_WIDTH_PX = 230;
const CONTROL_HEIGHT_PX = 34;
const ROW_HEIGHT_PX = 150;
const COLUMNS = 4;
const SMALL_COLUMNS = 2;

/** Tile spans (columns, rows) of a typical page, so the skeleton has the shape of the real grid. */
const TILES: readonly { readonly id: string; readonly columns: number; readonly rows: number }[] = [
  { id: 'a', columns: 1, rows: 1 },
  { id: 'b', columns: 1, rows: 1 },
  { id: 'c', columns: 1, rows: 1 },
  { id: 'd', columns: 1, rows: 1 },
  { id: 'e', columns: 3, rows: 2 },
  { id: 'f', columns: 1, rows: 2 },
  { id: 'g', columns: 2, rows: 1 },
  { id: 'h', columns: 2, rows: 1 },
];

/**
 * The page while it loads: a title bar and tiles in the 4-column grid's shape
 * (2 columns in a small window), shimmering. Pages and widgets use it as the
 * loading state; it is announced as busy rather than read tile by tile.
 */
export function PageSkeleton(): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <Box
      aria-busy="true"
      aria-label={t('loading')}
      role="status"
      sx={{ display: 'flex', flexDirection: 'column', gap: 3.5 }}
    >
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          minBlockSize: HEADER_HEIGHT_PX,
        }}
      >
        <Skeleton variant="rounded" width={TITLE_WIDTH_PX} height={20} />
        <Skeleton variant="rounded" width={CONTROL_WIDTH_PX} height={CONTROL_HEIGHT_PX} />
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))`,
          gridAutoRows: ROW_HEIGHT_PX,
          gap: 3.5,
          [`@media ${SMALL_WINDOW_QUERY}`]: {
            gridTemplateColumns: `repeat(${SMALL_COLUMNS}, minmax(0, 1fr))`,
          },
        }}
      >
        {TILES.map(({ id, columns, rows }) => (
          <Skeleton
            key={id}
            variant="rounded"
            height="auto"
            sx={{
              borderRadius: (theme) => `${theme.radii.tile}px`,
              gridColumn: `span ${Math.min(columns, COLUMNS)}`,
              gridRow: `span ${rows}`,
              [`@media ${SMALL_WINDOW_QUERY}`]: {
                gridColumn: `span ${Math.min(columns, SMALL_COLUMNS)}`,
              },
            }}
          />
        ))}
      </Box>
    </Box>
  );
}
