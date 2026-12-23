import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

const STRIP_HEIGHT_PX = 14;
const MIN_BLOCK_PX = 4;
const PERCENT = 100;

export interface StripBlock {
  readonly id: string;
  readonly startMs: number;
  readonly endMs: number;
  /** The whole story of the block: when, what, how long and which app. */
  readonly label: string;
}

const trackSx: SxProps<Theme> = (theme) => ({
  position: 'relative',
  height: STRIP_HEIGHT_PX,
  overflow: 'hidden',
  borderRadius: `${theme.radii.pill}px`,
  backgroundColor: theme.vars.palette.tokens.track,
});

function blockSx(start: string, width: string): SxProps<Theme> {
  return (theme) => ({
    position: 'absolute',
    insetBlock: 0,
    insetInlineStart: start,
    width,
    minWidth: MIN_BLOCK_PX,
    backgroundColor: theme.vars.palette.tokens.accent,
  });
}

function noonSx(start: string): SxProps<Theme> {
  return { position: 'absolute', insetInlineStart: start, transform: 'translateX(-50%)' };
}

interface Tick {
  readonly label: string;
  readonly atMs: number;
}

interface DayStripProps {
  readonly blocks: readonly StripBlock[];
  readonly startMs: number;
  readonly endMs: number;
  /** The clock at the start, the middle and the end of the day. */
  readonly ticks: { readonly start: string; readonly noon: Tick; readonly end: string };
}

/** The day as one bar, with a block for every slowdown. Time runs left to right in both languages. */
export function DayStrip({ blocks, startMs, endMs, ticks }: DayStripProps): React.JSX.Element {
  const share = (ms: number): string => `${(ms / (endMs - startMs)) * PERCENT}%`;
  return (
    // Inline style: the right-to-left style plugin would flip `direction` in `sx`.
    <Box dir="ltr" style={{ direction: 'ltr' }}>
      <Box sx={trackSx}>
        {blocks.map((block) => (
          <Tooltip key={block.id} title={block.label} enterTouchDelay={0}>
            <Box
              component="span"
              role="img"
              tabIndex={0}
              aria-label={block.label}
              sx={blockSx(share(block.startMs - startMs), share(block.endMs - block.startMs))}
            />
          </Tooltip>
        ))}
      </Box>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          position: 'relative',
          color: 'text.secondary',
        }}
      >
        <Typography variant="small">{ticks.start}</Typography>
        {/* Placed by time, so it stays under 12:00 on a 23 or 25 hour day. */}
        <Typography variant="small" sx={noonSx(share(ticks.noon.atMs - startMs))}>
          {ticks.noon.label}
        </Typography>
        <Typography variant="small">{ticks.end}</Typography>
      </Box>
    </Box>
  );
}
