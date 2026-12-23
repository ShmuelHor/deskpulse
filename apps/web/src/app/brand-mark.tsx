import Box from '@mui/material/Box';
import { type CSSObject, keyframes, type Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

/** The pulse line is 60 units long; the beat draws it in from the start. */
const PULSE_LENGTH = 60;
const BEAT_MS = 900;
const MARK_WIDTH_PX = 34;
const MARK_HEIGHT_PX = 29;
const STROKE_WIDTH = 3.5;

const beat = keyframes`
  0% { stroke-dashoffset: ${PULSE_LENGTH}; }
  55% { stroke-dashoffset: 0; }
  100% { stroke-dashoffset: -${PULSE_LENGTH}; }
`;

/** The mark's pulse beats while its brand row is hovered. */
export function brandHoverStyle(theme: Theme): CSSObject {
  return {
    '&:hover .brand-pulse': {
      animation: `${beat} ${BEAT_MS}ms ${theme.motionTokens.easing} 1`,
    },
    [theme.motionTokens.reducedMotion]: { '&:hover .brand-pulse': { animation: 'none' } },
  };
}

const outlineStyle = (theme: Theme): CSSObject => ({
  fill: 'none',
  stroke: theme.vars.palette.tokens.ink,
  strokeWidth: STROKE_WIDTH,
});

const standStyle = (theme: Theme): CSSObject => ({
  stroke: theme.vars.palette.tokens.ink,
  strokeWidth: STROKE_WIDTH,
  strokeLinecap: 'round',
});

const pulseStyle = (theme: Theme): CSSObject => ({
  fill: 'none',
  stroke: theme.vars.palette.tokens.accent,
  strokeWidth: STROKE_WIDTH,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  strokeDasharray: PULSE_LENGTH,
});

const WORDMARK_TRACKING = '-0.04em';
const WORDMARK_GAP = 2;

const wordmarkStyle = (theme: Theme): CSSObject => ({
  color: theme.vars.palette.tokens.ink,
  letterSpacing: WORDMARK_TRACKING,
  lineHeight: 1,
  paddingInlineStart: WORDMARK_GAP,
});

const pulseWordStyle = (theme: Theme): CSSObject => ({
  color: theme.vars.palette.tokens.accentText,
});

/** The DeskPulse mark: a monitor outline in ink with a pulse line in the accent (docs/DESIGN.md §1). */
export function BrandMark(): React.JSX.Element {
  return (
    <Box
      component="svg"
      aria-hidden="true"
      viewBox="0 0 52 44"
      sx={{ inlineSize: MARK_WIDTH_PX, blockSize: MARK_HEIGHT_PX, flexShrink: 0, display: 'block' }}
    >
      <Box component="rect" x="2" y="2" width="48" height="32" rx="7" sx={outlineStyle} />
      <Box component="path" d="M18 42h16" sx={standStyle} />
      <Box
        component="path"
        className="brand-pulse"
        d="M7 19h9l4-8 6 15 4-10 3 3h12"
        sx={pulseStyle}
      />
    </Box>
  );
}

/** "DeskPulse" in Inter, always left to right, with "Pulse" in the accent text color. */
export function BrandWordmark(): React.JSX.Element {
  return (
    <Typography variant="wordmark" sx={wordmarkStyle}>
      Desk
      <Box component="span" sx={pulseWordStyle}>
        Pulse
      </Box>
    </Typography>
  );
}
