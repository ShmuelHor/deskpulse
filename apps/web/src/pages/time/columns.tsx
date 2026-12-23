import Box from '@mui/material/Box';
import type { CSSObject, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

export interface Column {
  readonly key: string;
  /** Under the column. May be an app name, so untrusted: rendered as text. */
  readonly label: string;
  /** Over the column. */
  readonly value: string;
  readonly amount: number;
  /** A second, quieter bar beside the first: the same thing a week ago. */
  readonly previous?: number;
  /** The one column drawn in the accent. */
  readonly current: boolean;
  /** The whole column in words, for a screen reader and the pointer. */
  readonly description: string;
}

const EMPTY_BAR_PERCENT = 3;
const PERCENT = 100;

function barSx(
  amount: number,
  max: number,
  color: (theme: Theme) => string,
): (theme: Theme) => CSSObject {
  return (theme: Theme): CSSObject => ({
    flex: 1,
    height: `${max > 0 ? Math.max((amount / max) * PERCENT, EMPTY_BAR_PERCENT) : EMPTY_BAR_PERCENT}%`,
    borderRadius: `${theme.shape.radiusSm}px`,
    backgroundColor: color(theme),
  });
}

const trackColor = (theme: Theme): string => theme.vars.palette.tokens.track;
const mutedColor = (theme: Theme): string => theme.vars.palette.tokens.muted;
const accentColor = (theme: Theme): string => theme.vars.palette.tokens.accent;

/** Vertical bars in a row. A time axis passes `ltr`, which holds in both languages (DESIGN §7). */
export function Columns({
  columns,
  ltr = false,
}: {
  readonly columns: readonly Column[];
  readonly ltr?: boolean;
}): React.JSX.Element {
  const max = Math.max(0, ...columns.flatMap(({ amount, previous = 0 }) => [amount, previous]));
  return (
    <Box
      component="ul"
      // Inline, because the right-to-left style plugin would flip `direction` in `sx`.
      {...(ltr && { style: { direction: 'ltr' as const } })}
      sx={{
        display: 'flex',
        gap: 2,
        flexGrow: 1,
        minHeight: 0,
        margin: 0,
        padding: 0,
        listStyle: 'none',
      }}
    >
      {columns.map((column) => (
        <Box
          component="li"
          key={column.key}
          aria-label={column.description}
          title={column.description}
          sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}
        >
          <Typography variant="label" noWrap sx={{ textAlign: 'center' }}>
            {column.value}
          </Typography>
          <Box
            aria-hidden
            sx={{ flexGrow: 1, minHeight: 0, display: 'flex', alignItems: 'flex-end', gap: 0.5 }}
          >
            {column.previous !== undefined && <Box sx={barSx(column.previous, max, trackColor)} />}
            <Box sx={barSx(column.amount, max, column.current ? accentColor : mutedColor)} />
          </Box>
          <Typography
            variant="label"
            noWrap
            dir="auto"
            sx={(theme): CSSObject => ({
              textAlign: 'center',
              ...(column.current && { color: theme.vars.palette.tokens.accentText }),
            })}
          >
            {column.label}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
