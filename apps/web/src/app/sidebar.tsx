import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { type CSSObject, type Theme, useTheme } from '@mui/material/styles';
import Tooltip from '@mui/material/Tooltip';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { hrefOf, navPages, type PageRoute } from '../router/page-route.js';
import { BrandMark, BrandWordmark, brandHoverStyle } from './brand-mark.js';
import { useIsSmallWindow } from './small-window.js';

/** The sidebar's two widths in px (docs/DESIGN.md §6). */
export const SIDEBAR_WIDTH_PX = 228;
export const RAIL_WIDTH_PX = 68;
const NAV_ITEM_HEIGHT_PX = 40;
const TOGGLE_SIZE_PX = 30;
const ICON_SIZE_PX = 20;
const EXPAND_ICON_FLIP = 'scaleX(-1)';

interface SidebarProps {
  readonly pages: readonly PageRoute[];
}

interface NavEntryProps {
  readonly page: PageRoute;
  readonly collapsed: boolean;
  /** Settings sits in the footer in the muted color. */
  readonly muted?: boolean;
}

/**
 * The side of a tooltip that faces the content. MUI mirrors only the `-start`
 * and `-end` placements in RTL, so `right` has to be swapped by hand.
 */
function useTowardContent(): 'left' | 'right' {
  return useTheme().direction === 'rtl' ? 'left' : 'right';
}

function navEntryStyle(theme: Theme, collapsed: boolean, muted: boolean): CSSObject {
  return {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: 2.75,
    blockSize: NAV_ITEM_HEIGHT_PX,
    inlineSize: '100%',
    paddingInline: 2.75,
    borderRadius: `${theme.radii.control}px`,
    color: theme.vars.palette.tokens.ink,
    textDecoration: 'none',
    fontSize: theme.typography.body1.fontSize,
    justifyContent: 'flex-start',
    '&:hover': { backgroundColor: theme.vars.palette.tokens.hover },
    '&[aria-current="page"]': {
      backgroundColor: theme.vars.palette.tokens.navOn,
      color: theme.vars.palette.tokens.navOnText,
      fontWeight: theme.typography.fontWeightMedium,
    },
    '& svg': { flexShrink: 0, fontSize: ICON_SIZE_PX },
    ...(muted ? { color: theme.vars.palette.tokens.muted } : {}),
    ...(collapsed ? COLLAPSED_ITEM : {}),
  };
}

const COLLAPSED_ITEM: CSSObject = { justifyContent: 'center', paddingInline: 0 };

function NavEntry({ page, collapsed, muted = false }: NavEntryProps): React.JSX.Element | null {
  const { t } = useTranslation(page.namespace);
  const Icon = page.icon;
  const placement = useTowardContent();
  if (Icon === undefined) {
    return null;
  }
  const label = t('title');
  return (
    <li>
      {/* The rail shows no text, so the tooltip is the visible name and aria-label the accessible one. */}
      <Tooltip title={collapsed ? label : ''} placement={placement} arrow disableInteractive>
        <ButtonBase
          component={Link}
          to={hrefOf(page)}
          activeOptions={{ exact: true }}
          aria-label={label}
          sx={(theme: Theme): CSSObject => navEntryStyle(theme, collapsed, muted)}
        >
          <Icon aria-hidden="true" />
          {collapsed ? null : <span>{label}</span>}
        </ButtonBase>
      </Tooltip>
    </li>
  );
}

const LIST_STYLE: CSSObject = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 0.5,
};

const BRAND_GAP = { rail: 2.5, full: 1.5 } as const;
const BRAND_PADDING_INLINE = 0.5;
const FOOTER_PADDING_BLOCK = 2;
const FOOTER_MARGIN_BLOCK = 1.5;
const BRAND_MARGIN_BLOCK_END = 3;

function brandRowStyle(theme: Theme, collapsed: boolean): CSSObject {
  return {
    ...brandHoverStyle(theme),
    display: 'flex',
    flexDirection: collapsed ? 'column' : 'row',
    alignItems: 'center',
    gap: collapsed ? BRAND_GAP.rail : BRAND_GAP.full,
    minBlockSize: NAV_ITEM_HEIGHT_PX,
    marginBlockEnd: BRAND_MARGIN_BLOCK_END,
    paddingInline: collapsed ? 0 : BRAND_PADDING_INLINE,
  };
}

function footerListStyle(theme: Theme): CSSObject {
  return {
    ...LIST_STYLE,
    borderBlockStart: `1px solid ${theme.vars.palette.tokens.line}`,
    paddingBlockStart: FOOTER_PADDING_BLOCK,
    marginBlockStart: FOOTER_MARGIN_BLOCK,
  };
}

function sidebarStyle(theme: Theme, collapsed: boolean): CSSObject {
  return {
    inlineSize: collapsed ? RAIL_WIDTH_PX : SIDEBAR_WIDTH_PX,
    position: 'relative',
    zIndex: 1,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 0.5,
    boxSizing: 'border-box',
    blockSize: '100%',
    paddingBlock: 3.5,
    paddingInline: 2.5,
    backgroundColor: theme.vars.palette.tokens.glass,
    border: `1px solid ${theme.vars.palette.tokens.glassBorder}`,
    borderRadius: `${theme.radii.tile}px`,
    backdropFilter: theme.liveBlur,
    transition: `inline-size ${theme.motionTokens.duration.sidebar}ms ${theme.motionTokens.easing}`,
    [theme.motionTokens.reducedMotion]: { transition: 'none' },
  };
}

function toggleStyle(theme: Theme, collapsed: boolean): CSSObject {
  return {
    inlineSize: TOGGLE_SIZE_PX,
    blockSize: TOGGLE_SIZE_PX,
    flexShrink: 0,
    marginInlineStart: collapsed ? 0 : 'auto',
    borderRadius: '9px',
    border: `1px solid ${theme.vars.palette.tokens.glassBorder}`,
    backgroundColor: theme.vars.palette.tokens.dialog,
    color: theme.vars.palette.tokens.muted,
    '&:hover': {
      backgroundColor: theme.vars.palette.tokens.accentSoft,
      color: theme.vars.palette.tokens.accentText,
      borderColor: 'transparent',
    },
    // Chevrons point toward the content in the user's reading direction.
    '[dir="rtl"] & svg': { transform: EXPAND_ICON_FLIP },
  };
}

/**
 * The glass sidebar: the brand row with a collapse button, the pages, and
 * Settings at the bottom. Under 1100px it starts as the 68px icon rail; the
 * user's own choice then wins until the window crosses that size again.
 */
export function Sidebar({ pages }: SidebarProps): React.JSX.Element {
  const { t } = useTranslation();
  const { t: shell } = useTranslation('shell');
  const small = useIsSmallWindow();
  const placement = useTowardContent();
  const [choice, setChoice] = useState<boolean>();
  const [seenSmall, setSeenSmall] = useState(small);
  if (seenSmall !== small) {
    // Crossing the breakpoint drops the choice, so the new size starts at its default.
    setSeenSmall(small);
    setChoice(undefined);
  }
  const collapsed = choice ?? small;
  const toggleLabel = collapsed ? shell('expand') : shell('collapse');
  // Chevron pointing to where the sidebar will move: toward the content to open, away to close.
  const ToggleIcon = collapsed ? ChevronRightRounded : ChevronLeftRounded;
  return (
    <Box component="aside" sx={(theme: Theme): CSSObject => sidebarStyle(theme, collapsed)}>
      <Box sx={(theme: Theme): CSSObject => brandRowStyle(theme, collapsed)}>
        <Box role="img" aria-label={t('appName')} sx={{ display: 'inline-flex' }}>
          <BrandMark />
        </Box>
        {collapsed ? null : <BrandWordmark />}
        <Tooltip title={toggleLabel} placement={placement} arrow disableInteractive>
          <ButtonBase
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            onClick={(): void => setChoice(!collapsed)}
            sx={(theme: Theme): CSSObject => toggleStyle(theme, collapsed)}
          >
            <ToggleIcon fontSize="small" />
          </ButtonBase>
        </Tooltip>
      </Box>
      <Box
        component="nav"
        aria-label={t('nav.label')}
        sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}
      >
        <Box component="ul" sx={{ ...LIST_STYLE, flexGrow: 1 }}>
          {navPages(pages, 'main').map((page) => (
            <NavEntry key={page.path} page={page} collapsed={collapsed} />
          ))}
        </Box>
        <Box component="ul" sx={footerListStyle}>
          {navPages(pages, 'footer').map((page) => (
            <NavEntry key={page.path} page={page} collapsed={collapsed} muted />
          ))}
        </Box>
      </Box>
    </Box>
  );
}
