import { GRID_COLUMNS } from '@deskpulse/shared/layouts/layout';
import { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Snackbar from '@mui/material/Snackbar';
import type { SxProps, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import {
  GridLayout,
  type Layout,
  type LayoutItem,
  type ResizeHandleAxis,
  useContainerWidth,
} from 'react-grid-layout';
import { useTranslation } from 'react-i18next';

import { Button } from '../components/button.js';
import { AddDrawer } from './add-drawer.js';
import { gridCompactor } from './grid-compactor.js';
import { GridGuides } from './grid-guides.js';
import { mirrorColumn, placeWidgets } from './layout-model.js';
import { ResizeCorner } from './resize-corner.js';
import type { WidgetGridController } from './use-widget-grid.js';
import { WidgetMenu } from './widget-menu.js';
import { definitionOf, type WidgetSize } from './widget-registry.js';
import { WidgetTile } from './widget-tile.js';
import type { WidgetSource } from './widget-types.js';

const ROW_HEIGHT_PX = 150;
const GAP_PX = 14;
const UNDO_MS = 5000;
// The library positions items from the physical top-left and only writes a translate, so the
// layout is left to right in every language and each item gets the page's direction back.
// Inline styles, because the right-to-left style plugin would flip `direction` in `sx`.
const LAYOUT_STYLE = { direction: 'ltr' } as const;
const DRAG_THRESHOLD_PX = 4;
const CHROME_SELECTOR = 'button, input, [role="dialog"]';
const LOADING: WidgetSource = { status: 'loading' };

interface Sizing extends WidgetSize {
  readonly id: WidgetId;
}

interface OpenMenu {
  readonly id: WidgetId;
  readonly anchor: HTMLElement;
}

function gridSx(editing: boolean): SxProps<Theme> {
  return (theme) => {
    const { flip } = theme.motionTokens.duration;
    const move = `${flip}ms ${theme.motionTokens.easing}`;
    return {
      position: 'relative',
      '& > .react-grid-layout': { position: 'relative' },
      '& > .react-grid-layout > .react-grid-item': {
        transition: `transform ${move}, width ${move}, height ${move}`,
        [theme.motionTokens.reducedMotion]: { transition: 'none' },
        // Nested so it outranks the transition above: a held tile must follow the pointer.
        '&.react-draggable-dragging, &.resizing': {
          transition: 'none',
          zIndex: 2,
          boxShadow: theme.elevation.dragged,
          borderRadius: `${theme.radii.tile}px`,
        },
      },
      '& .react-grid-placeholder': {
        backgroundColor: theme.vars.palette.tokens.accentSoft,
        borderRadius: `${theme.radii.tile}px`,
        zIndex: 1,
      },
      // The glass of a tile lets the guides behind it through, so in edit mode it gets a
      // solid backing.
      ...(editing && {
        '& > .react-grid-layout > .react-grid-item:not(.react-grid-placeholder)': {
          backgroundColor: theme.vars.palette.tokens.bg,
          borderRadius: `${theme.radii.tile}px`,
        },
      }),
    };
  };
}

const hiddenSx = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

function widgetIdOf(value: string): WidgetId | undefined {
  const parsed = WidgetId.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * A page's widget grid: 4 columns (2 in a small window) of tiles, with edit mode, the add
 * drawer, the undo toast and the per-widget loading and error states. The page supplies the
 * widget bodies through `useWidgetGrid`'s `sources`; the engine owns everything around them.
 */
export function WidgetGrid({ grid }: { readonly grid: WidgetGridController }): React.JSX.Element {
  const { t } = useTranslation('widgets');
  const { width, containerRef } = useContainerWidth();
  // The grid library keeps its own copy of the layout while an item moves, and only takes ours
  // back when ours changes. Bumping this key drops its copy after a change we refused.
  const [revision, setRevision] = useState(0);
  const [sizing, setSizing] = useState<Sizing | undefined>(undefined);
  const [menu, setMenu] = useState<OpenMenu | undefined>(undefined);
  const [dismissed, setDismissed] = useState(0);
  const dropping = useRef<WidgetId | undefined>(undefined);
  const { columns, rtl, editing, widgets } = grid;
  const interactive = editing && grid.loadState === 'ready';

  const placed = useMemo(() => placeWidgets(widgets, columns), [widgets, columns]);
  const layout = useMemo<Layout>(
    () =>
      placed.map(
        ({ widget, x, y, w, h }): LayoutItem => ({
          i: widget.id,
          x: rtl ? mirrorColumn(x, w, columns) : x,
          y,
          w,
          h,
          maxH: GRID_COLUMNS,
        }),
      ),
    [placed, rtl, columns],
  );
  const resizing = useRef(false);
  const compactor = useMemo(
    () => gridCompactor({ committed: placed, rtl, isResizing: () => resizing.current }),
    [placed, rtl],
  );
  // The grid library only knows left to right: in Hebrew the layout is mirrored on the way
  // in and out, and the resize handle sits on the other corner.
  const handle: ResizeHandleAxis = rtl ? 'sw' : 'se';
  const gridConfig = useMemo(
    () => ({
      cols: columns,
      rowHeight: ROW_HEIGHT_PX,
      margin: [GAP_PX, GAP_PX] as const,
      containerPadding: [0, 0] as const,
    }),
    [columns],
  );
  const dragConfig = useMemo(
    () => ({ enabled: interactive, cancel: CHROME_SELECTOR, threshold: DRAG_THRESHOLD_PX }),
    [interactive],
  );
  const resizeConfig = useMemo(
    () => ({
      enabled: interactive,
      // `enabled` alone leaves the corners in the DOM: the library only marks them for its
      // stylesheet to hide, and the app does not load it.
      handles: interactive ? [handle] : [],
      handleComponent: (axis: ResizeHandleAxis, ref: React.Ref<HTMLElement>): ReactNode => (
        <ResizeCorner axis={axis} rtl={rtl} innerRef={ref} />
      ),
    }),
    [interactive, handle, rtl],
  );

  const dropConfig = useMemo(
    () => ({
      enabled: interactive,
      defaultItem: { w: 1, h: 1 },
      onDragOver: (): WidgetSize | false => {
        const id = dropping.current;
        return id === undefined ? false : definitionOf(id).defaultSize;
      },
    }),
    [interactive],
  );

  const finishResize = (item: LayoutItem | null): void => {
    resizing.current = false;
    setSizing(undefined);
    const id = item === null ? undefined : widgetIdOf(item.i);
    if (item === null || id === undefined) {
      return;
    }
    // Refused, so our layout stays as it was and the library has to be made to take it again.
    if (grid.commitResize(id, { w: item.w, h: item.h }) === 'refused') {
      setRevision((current) => current + 1);
    }
  };

  const message = grid.message;
  const nameOf = (id: WidgetId): string => t(`names.${id}`);
  const menuWidget = widgets.find((widget) => widget.id === menu?.id);

  return (
    // While saving, a change would be lost, so nothing in the grid takes input.
    <Box inert={grid.saving}>
      {editing && (
        <Typography
          variant="small"
          sx={{ display: 'block', marginBlockEnd: 3, color: 'text.secondary' }}
        >
          {t('edit.hint')}
        </Typography>
      )}
      {grid.drawerOpen && (
        <AddDrawer
          available={grid.available}
          onAdd={(id): void => grid.add(id)}
          onDragStart={(id): void => {
            dropping.current = id;
          }}
          onDragEnd={(): void => {
            dropping.current = undefined;
          }}
        />
      )}
      {widgets.length === 0 && grid.loadState === 'ready' && (
        <Typography variant="small">{t('edit.empty')}</Typography>
      )}
      {/* Always mounted: the width is measured on this element, whatever it shows. */}
      <Box ref={containerRef} sx={gridSx(interactive)}>
        {interactive && (
          <GridGuides
            columns={columns}
            rows={Math.max(1, ...placed.map(({ y, h }) => y + h))}
            rowHeight={ROW_HEIGHT_PX}
            gap={GAP_PX}
          />
        )}
        {grid.loadState === 'error' ? (
          <Alert
            severity="warning"
            action={<Button onClick={grid.retryLoad}>{t('state.layoutRetry')}</Button>}
          >
            {t('state.layoutError')}
          </Alert>
        ) : (
          <GridLayout
            key={revision}
            className="react-grid-layout"
            style={LAYOUT_STYLE}
            width={width}
            layout={layout}
            gridConfig={gridConfig}
            dragConfig={dragConfig}
            resizeConfig={resizeConfig}
            dropConfig={dropConfig}
            compactor={compactor}
            onDragStop={(items): void => grid.commitOrder(items.map((item) => item.i))}
            onResizeStart={(): void => {
              resizing.current = true;
            }}
            onResize={(_items, _before, item): void => {
              const id = item === null ? undefined : widgetIdOf(item.i);
              setSizing(
                item === null || id === undefined ? undefined : { id, w: item.w, h: item.h },
              );
            }}
            onResizeStop={(_items, _before, item): void => finishResize(item)}
            onDrop={(items, item): void => {
              const id = dropping.current;
              dropping.current = undefined;
              if (id !== undefined && item !== undefined) {
                // The compactor keeps the items in reading order, the dropped one included.
                const after = items[items.findIndex((other) => other.i === item.i) + 1];
                grid.add(id, after === undefined ? undefined : widgetIdOf(after.i));
              }
            }}
          >
            {placed.map(({ widget, w, h }) => (
              <Box key={widget.id} style={{ direction: rtl ? 'rtl' : 'ltr' }}>
                <WidgetTile
                  widget={widget}
                  size={{ w, h }}
                  source={
                    grid.loadState === 'loading' ? LOADING : (grid.sources[widget.id] ?? LOADING)
                  }
                  editing={interactive}
                  rtl={rtl}
                  sizing={sizing?.id === widget.id ? sizing : undefined}
                  menuOpen={menu?.id === widget.id}
                  onCommand={(command, tile): void => {
                    if (command.type === 'menu') {
                      setMenu({ id: widget.id, anchor: tile });
                    } else if (command.type === 'close') {
                      setMenu(undefined);
                    } else {
                      grid.runKey(widget.id, command);
                    }
                  }}
                  onMenu={(anchor): void => setMenu({ id: widget.id, anchor })}
                  onRemove={(): void => grid.remove(widget.id)}
                />
              </Box>
            ))}
          </GridLayout>
        )}
      </Box>
      {menu !== undefined && menuWidget !== undefined && (
        <WidgetMenu
          widget={menuWidget}
          name={nameOf(menuWidget.id)}
          anchor={menu.anchor}
          onClose={(): void => setMenu(undefined)}
          onView={(view): void => grid.pickView(menuWidget.id, view)}
          onSize={(size): void => grid.pickSize(menuWidget.id, size)}
          onOption={(key, value): void => grid.pickOption(menuWidget.id, key, value)}
          onRemove={(): void => {
            setMenu(undefined);
            grid.remove(menuWidget.id);
          }}
        />
      )}
      <Box role="status" aria-live="polite" sx={hiddenSx}>
        {message === undefined ? '' : t(`messages.${message.kind}`, { name: nameOf(message.id) })}
      </Box>
      <Snackbar
        key={grid.removals}
        open={grid.removed !== undefined}
        autoHideDuration={UNDO_MS}
        onClose={(_event, reason): void => {
          if (reason !== 'clickaway') {
            grid.dismissUndo();
          }
        }}
        message={t('undo.removed', {
          name: grid.removed === undefined ? '' : nameOf(grid.removed.widget.id),
        })}
        action={<Button onClick={grid.undoRemove}>{t('undo.action')}</Button>}
      />
      <Snackbar
        open={message?.kind === 'wontFit' && message.serial !== dismissed}
        autoHideDuration={UNDO_MS}
        onClose={(): void => setDismissed(message?.serial ?? 0)}
        message={message === undefined ? '' : t('messages.wontFit', { name: nameOf(message.id) })}
      />
    </Box>
  );
}
