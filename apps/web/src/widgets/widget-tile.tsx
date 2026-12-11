import type { LayoutWidget } from '@deskpulse/shared/layouts/layout';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import RemoveIcon from '@mui/icons-material/Remove';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import type { SxProps, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { commandForKey, type KeyCommand } from './keyboard.js';
import { isOn, optionsOf, viewOf, type WidgetSize } from './widget-registry.js';
import { WidgetError, WidgetSkeleton } from './widget-states.js';
import type { WidgetSource } from './widget-types.js';

const EDIT_OUTLINE_PX = 1.5;
const SIZING_OUTLINE_PX = 2;
const TOOL_INSET = 2;

function tileSx(editing: boolean, sizing: boolean): SxProps<Theme> {
  return (theme) => ({
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minWidth: 0,
    minHeight: 0,
    padding: 4,
    overflow: 'hidden',
    ...(editing && {
      outline: `${sizing ? SIZING_OUTLINE_PX : EDIT_OUTLINE_PX}px ${sizing ? 'solid' : 'dashed'} ${theme.vars.palette.tokens.accent}`,
      outlineOffset: -EDIT_OUTLINE_PX,
      cursor: 'grab',
      userSelect: 'none',
      '&:active': { cursor: 'grabbing' },
      '&:focus-visible': {
        outline: `${SIZING_OUTLINE_PX}px solid ${theme.vars.palette.tokens.accent}`,
      },
    }),
  });
}

const gripSx: SxProps<Theme> = (theme) => ({
  position: 'absolute',
  insetBlockStart: 0,
  insetInline: 0,
  marginInline: 'auto',
  width: 'fit-content',
  lineHeight: 0,
  color: theme.vars.palette.tokens.muted,
});

const badgeSx: SxProps<Theme> = (theme) => ({
  position: 'absolute',
  insetBlockEnd: TOOL_INSET,
  insetInlineStart: TOOL_INSET,
  paddingInline: 2,
  borderRadius: `${theme.radii.pill}px`,
  backgroundColor: theme.vars.palette.tokens.accent,
  color: theme.vars.palette.tokens.onAccent,
});

export interface WidgetTileProps {
  readonly widget: LayoutWidget;
  /** The size drawn: the saved one, squeezed to the grid's columns. */
  readonly size: WidgetSize;
  readonly source: WidgetSource;
  readonly editing: boolean;
  readonly rtl: boolean;
  /** The live size while the corner is dragged, shown as a badge. */
  readonly sizing: WidgetSize | undefined;
  readonly menuOpen: boolean;
  readonly onCommand: (command: KeyCommand, tile: HTMLElement) => void;
  readonly onMenu: (anchor: HTMLElement) => void;
  readonly onRemove: () => void;
}

/**
 * One tile of the grid: the glass frame, the title and, by the widget's status, its body, a
 * skeleton or an error with retry. In edit mode it also carries the grip, the ⋯ and remove
 * buttons, and answers the keyboard (DESIGN §6).
 */
export function WidgetTile({
  widget,
  size,
  source,
  editing,
  rtl,
  sizing,
  menuOpen,
  onCommand,
  onMenu,
  onRemove,
}: WidgetTileProps): React.JSX.Element {
  const { t } = useTranslation('widgets');
  const name = t(`names.${widget.id}`);
  const options = optionsOf(widget);
  const showTitle = isOn(options, 'title');

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    // Keys typed inside the tile's own controls (switches, buttons) are theirs.
    if (!editing || event.target !== event.currentTarget) {
      return;
    }
    const command = commandForKey({ key: event.key, shiftKey: event.shiftKey, rtl });
    if (command !== undefined) {
      event.preventDefault();
      onCommand(command, event.currentTarget);
    }
  };

  return (
    <Paper
      component="section"
      aria-label={name}
      tabIndex={editing ? 0 : undefined}
      onKeyDown={onKeyDown}
      sx={tileSx(editing, sizing !== undefined)}
    >
      {editing && (
        <>
          <Box aria-hidden sx={gripSx}>
            <DragIndicatorIcon fontSize="small" sx={{ transform: 'rotate(90deg)' }} />
          </Box>
          <Box
            sx={{
              position: 'absolute',
              insetBlockStart: TOOL_INSET,
              insetInlineEnd: TOOL_INSET,
              display: 'flex',
              gap: 1,
              zIndex: 1,
            }}
          >
            <IconButton
              size="small"
              aria-label={t('menu.open', { name })}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={(event): void => onMenu(event.currentTarget)}
            >
              <MoreHorizIcon fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              aria-label={t('menu.removeNamed', { name })}
              onClick={onRemove}
            >
              <RemoveIcon fontSize="small" />
            </IconButton>
          </Box>
        </>
      )}
      {sizing !== undefined && (
        <Typography variant="small" sx={badgeSx}>
          {`${sizing.w} × ${sizing.h}`}
        </Typography>
      )}
      <Body
        name={name}
        widget={widget}
        size={size}
        source={source}
        editing={editing}
        showTitle={showTitle}
      />
    </Paper>
  );
}

interface BodyProps {
  readonly name: string;
  readonly widget: LayoutWidget;
  readonly size: WidgetSize;
  readonly source: WidgetSource;
  readonly editing: boolean;
  readonly showTitle: boolean;
}

function Body({ name, widget, size, source, editing, showTitle }: BodyProps): React.JSX.Element {
  if (source.status === 'loading') {
    return <WidgetSkeleton name={name} />;
  }
  if (source.status === 'error') {
    return (
      <>
        {showTitle && <Typography variant="widgetTitle">{name}</Typography>}
        <WidgetError name={name} onRetry={source.onRetry} />
      </>
    );
  }
  return (
    <>
      {showTitle && (
        <Box
          sx={{ display: 'flex', alignItems: 'baseline', gap: 2, justifyContent: 'space-between' }}
        >
          <Typography variant="widgetTitle">{name}</Typography>
          {source.note !== undefined && <Typography variant="label">{source.note}</Typography>}
        </Box>
      )}
      <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {source.render({
          id: widget.id,
          view: viewOf(widget),
          options: optionsOf(widget),
          size,
          editing,
        })}
      </Box>
    </>
  );
}
