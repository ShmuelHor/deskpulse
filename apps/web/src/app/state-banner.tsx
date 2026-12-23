import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import type { CSSObject, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

/** `warn` for something the user should fix; `focus` for the focus-mode bar. */
export type StateBannerTone = 'warn' | 'focus';

export interface StateBannerAction {
  readonly label: string;
  readonly onClick: () => void;
  /** Ignores clicks while the action runs. The button stays focusable, unlike `disabled`. */
  readonly busy?: boolean;
}

export interface StateBannerProps {
  readonly tone: StateBannerTone;
  /** A decorative icon, rendered in a 30px tile. */
  readonly icon: ReactNode;
  /** The bold lead-in, such as "The background services aren't responding." */
  readonly title: string;
  /** The muted sentence after it. */
  readonly text?: string;
  readonly action?: StateBannerAction;
  /** A quiet second button, such as "Later". */
  readonly secondary?: StateBannerAction;
}

const ICON_TILE_PX = 30;
const ICON_TILE_RADIUS_PX = 9;
const BUTTON_HEIGHT_PX = 32;
const BUSY_OPACITY = 0.55;

function iconTileSx(tone: StateBannerTone): (theme: Theme) => CSSObject {
  return (theme: Theme): CSSObject => {
    const { tokens } = theme.vars.palette;
    return {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      inlineSize: ICON_TILE_PX,
      blockSize: ICON_TILE_PX,
      borderRadius: `${ICON_TILE_RADIUS_PX}px`,
      backgroundColor: tone === 'focus' ? tokens.accent : tokens.accentSoft,
      color: tone === 'focus' ? tokens.onAccent : tokens.warn,
    };
  };
}

const BANNER_GAP = 3;
const BANNER_PADDING_BLOCK = 3;
const BANNER_PADDING_INLINE = 4;

function bannerStyle(theme: Theme, tone: StateBannerTone): CSSObject {
  const { tokens } = theme.vars.palette;
  return {
    display: 'flex',
    alignItems: 'center',
    gap: BANNER_GAP,
    paddingBlock: BANNER_PADDING_BLOCK,
    paddingInline: BANNER_PADDING_INLINE,
    borderRadius: `${theme.radii.menu}px`,
    border: `1px solid ${tone === 'focus' ? 'transparent' : tokens.glassBorder}`,
    backgroundColor: tone === 'focus' ? tokens.accentSoft : tokens.dialog,
  };
}

const mutedStyle = (theme: Theme): CSSObject => ({ color: theme.vars.palette.tokens.muted });

const quietButtonStyle = (theme: Theme): CSSObject => ({
  blockSize: BUTTON_HEIGHT_PX,
  color: theme.vars.palette.tokens.muted,
});

/**
 * A state banner above the page (docs/DESIGN.md §8): a tinted icon tile, a
 * title with its explanation, and up to two actions. It is a polite live region,
 * so a screen reader hears it appear without being interrupted.
 */
export function StateBanner({
  tone,
  icon,
  title,
  text,
  action,
  secondary,
}: StateBannerProps): React.JSX.Element {
  return (
    <Box role="status" sx={(theme: Theme): CSSObject => bannerStyle(theme, tone)}>
      <Box aria-hidden="true" sx={iconTileSx(tone)}>
        {icon}
      </Box>
      <Typography component="div" sx={{ flexGrow: 1, minInlineSize: 0 }}>
        <Box component="span" sx={{ fontWeight: 'fontWeightBold' }}>
          {title}
        </Box>
        {text === undefined ? null : (
          <Box component="span" sx={mutedStyle}>
            {' '}
            {text}
          </Box>
        )}
      </Typography>
      {secondary === undefined ? null : (
        <Button variant="text" size="small" onClick={secondary.onClick} sx={quietButtonStyle}>
          {secondary.label}
        </Button>
      )}
      {action === undefined ? null : (
        <Button
          variant={tone === 'warn' ? 'outlined' : 'contained'}
          size="small"
          onClick={action.busy === true ? undefined : action.onClick}
          aria-disabled={action.busy}
          sx={{ blockSize: BUTTON_HEIGHT_PX, opacity: action.busy === true ? BUSY_OPACITY : 1 }}
        >
          {action.label}
        </Button>
      )}
    </Box>
  );
}
