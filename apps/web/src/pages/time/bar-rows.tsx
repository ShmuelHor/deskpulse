import Box from '@mui/material/Box';
import type { CSSObject } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

export interface BarRow {
  readonly key: string;
  /** May be an app name, so untrusted: rendered as text. */
  readonly label: string;
  readonly value: string;
  /** The bar's length against the longest row, or no bar at all. */
  readonly share?: number;
  /** The one row drawn in the accent. */
  readonly current: boolean;
}

const PERCENT = 100;
const BAR_PX = 6;

/** A readable list: a name, an optional bar and a time on each row (DESIGN §7). */
export function BarRows({
  rows,
  rowPx,
  stacked = false,
  columns = 1,
}: {
  readonly rows: readonly BarRow[];
  readonly rowPx: number;
  /** For a narrow tile: the bar goes under the name and the time, so neither is cut. */
  readonly stacked?: boolean;
  /** The rows fill one column from the top, then the next. */
  readonly columns?: number;
}): React.JSX.Element {
  return (
    <Box
      component="ul"
      sx={{
        margin: 0,
        padding: 0,
        listStyle: 'none',
        ...(columns > 1 && {
          display: 'grid',
          gridAutoFlow: 'column',
          gridTemplateRows: `repeat(${Math.ceil(rows.length / columns)}, auto)`,
          gridAutoColumns: 'minmax(0, 1fr)',
          columnGap: 6,
        }),
      }}
    >
      {rows.map((row) => (
        <Box
          component="li"
          key={row.key}
          sx={{
            display: 'flex',
            alignItems: 'center',
            columnGap: 3,
            height: `${stacked ? rowPx * 2 : rowPx}px`,
            ...(stacked && { flexWrap: 'wrap', alignContent: 'center' }),
          }}
        >
          <Typography
            variant="small"
            noWrap
            dir="auto"
            title={row.label}
            sx={{
              // Chrome's way to align by the parent's direction, not the name's own.
              textAlign: '-webkit-match-parent',
              minWidth: 0,
              ...(row.share === undefined || stacked
                ? { flexGrow: 1 }
                : { flexBasis: '35%', flexShrink: 0 }),
            }}
          >
            {row.label}
          </Typography>
          {row.share !== undefined && (
            <Box
              aria-hidden
              sx={(theme): CSSObject => ({
                flexGrow: 1,
                ...(stacked && { order: 1, flexBasis: '100%' }),
                height: BAR_PX,
                borderRadius: `${theme.radii.pill}px`,
                backgroundColor: theme.vars.palette.tokens.track,
              })}
            >
              <Box
                sx={(theme): CSSObject => ({
                  width: `${row.share === undefined ? 0 : row.share * PERCENT}%`,
                  height: '100%',
                  borderRadius: 'inherit',
                  backgroundColor: row.current
                    ? theme.vars.palette.tokens.accent
                    : theme.vars.palette.tokens.muted,
                })}
              />
            </Box>
          )}
          <Typography variant="label" noWrap sx={{ minWidth: '6ch', textAlign: 'end' }}>
            {row.value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
