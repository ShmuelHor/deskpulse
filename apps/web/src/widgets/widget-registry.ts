import type { LayoutWidget } from '@deskpulse/shared/layouts/layout';
import { GRID_COLUMNS } from '@deskpulse/shared/layouts/layout';
import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';

/** What a widget shows: one number, a detail view, a readable list, a table or an action. */
export type WidgetKind = 'metric' | 'detail' | 'list' | 'table' | 'action';

/** A tile's size in grid cells. */
export interface WidgetSize {
  readonly w: number;
  readonly h: number;
}

/** A switch in a widget's ⋯ menu. Options are always on/off and are saved only when they differ from `initial`. */
export interface OptionDefinition {
  /** The saved key and the suffix of the i18n key `widgets:options.<key>`. */
  readonly key: string;
  readonly initial: boolean;
}

/**
 * The room a widget needs for its current view and options (DESIGN §6, content-aware sizing).
 * A size fits when it is at least `minW` wide, `minH` tall and has `minCells` cells in all.
 */
export interface SizeRequirement {
  readonly minW: number;
  readonly minH: number;
  readonly minCells: number;
}

/** One entry of the registry: what the engine needs to know about a widget besides its body. */
export interface WidgetDefinition {
  readonly kind: WidgetKind;
  /** The size a widget has when it is added, and in the page defaults. */
  readonly defaultSize: WidgetSize;
  /** The views of the ⋯ menu. The first is the default view; empty when the widget has one look. */
  readonly views: readonly string[];
  readonly options: readonly OptionDefinition[];
}

/** The resolved flags of a widget: its saved options over the defaults. */
export type WidgetOptions = Readonly<Record<string, boolean>>;

const METRIC_VIEWS = ['ring', 'bars', 'line', 'meter', 'number'] as const;
const NO_VIEWS: readonly string[] = [];
const TITLE: OptionDefinition = { key: 'title', initial: true };
const COMPACT: OptionDefinition = { key: 'compact', initial: false };
const SMALL: WidgetSize = { w: 1, h: 1 };
const WIDE: WidgetSize = { w: 2, h: 1 };
const LARGE: WidgetSize = { w: 2, h: 2 };
const FULL_WIDTH: WidgetSize = { w: GRID_COLUMNS, h: 4 };

/** The saved layout's size presets of the ⋯ menu (DESIGN §6). */
export const SIZE_PRESETS = {
  small: SMALL,
  wide: WIDE,
  tall: { w: 1, h: 2 },
  large: LARGE,
  full: { w: GRID_COLUMNS, h: 2 },
} as const satisfies Record<string, WidgetSize>;

function metric(
  defaultView: string,
  extra: readonly OptionDefinition[] = [],
  defaultSize: WidgetSize = SMALL,
): WidgetDefinition {
  const others = METRIC_VIEWS.filter((view) => view !== defaultView);
  return {
    kind: 'metric',
    defaultSize,
    views: [defaultView, ...others],
    options: [TITLE, ...extra],
  };
}

function detail(
  detailView: string,
  extra: readonly OptionDefinition[] = [],
  defaultSize: WidgetSize = WIDE,
): WidgetDefinition {
  const views = [detailView, 'ring', 'bars', 'line', 'number'];
  return { kind: 'detail', defaultSize, views, options: [TITLE, ...extra] };
}

function list(defaultSize: WidgetSize = LARGE): WidgetDefinition {
  return { kind: 'list', defaultSize, views: NO_VIEWS, options: [TITLE, COMPACT] };
}

/** An option that starts on or off. */
function flag(key: string, initial: boolean): OptionDefinition {
  return { key, initial };
}

/**
 * The widget registry: kind, default size, views and options of every widget in the shared
 * catalog. Typed over `WidgetId`, so a widget added to the catalog fails to compile until it
 * is described here. Widget bodies are not part of it: pages supply those.
 */
export const WIDGET_REGISTRY: Readonly<Record<WidgetId, WidgetDefinition>> = {
  cpu: metric('ring', [flag('cores', false)]),
  memory: metric('ring'),
  disk: metric('ring'),
  battery: metric('ring', [flag('timeLeft', true)]),
  network: metric('line', [flag('uploadLine', true)], WIDE),
  temperature: metric('number', [flag('fanSpeed', true)]),
  'load-today': detail('waves', [flag('slowdownMarks', true)]),
  'needs-attention': list(),
  'active-time': detail('hours', [flag('appNames', true)]),
  focus: { kind: 'action', defaultSize: SMALL, views: NO_VIEWS, options: [TITLE] },
  docker: list(),
  updates: list(),
  status: list(),
  'week-by-day': detail('days', [], LARGE),
  'by-app': { ...detail('list', [COMPACT], LARGE), options: [TITLE, COMPACT] },
  'focus-week': list(),
  'slowdowns-today': list(),
  'heat-memory': list(),
  'battery-detail': list(),
  power: list(),
  processes: { kind: 'table', defaultSize: FULL_WIDTH, views: NO_VIEWS, options: [TITLE, COMPACT] },
  'disk-space': list(),
  cleanup: list(),
  'update-details': list(),
  'startup-apps': list(),
  'start-focus': list(),
  'last-focus': list(),
  profiles: list(),
  'held-alerts': list(),
};

const ONE_CELL: SizeRequirement = { minW: 1, minH: 1, minCells: 1 };
const TWO_CELLS: SizeRequirement = { minW: 1, minH: 1, minCells: 2 };
const DETAIL_ROOM: SizeRequirement = { minW: 2, minH: 1, minCells: 2 };
const LIST_ROOM: SizeRequirement = { minW: 2, minH: 2, minCells: 4 };
const COMPACT_LIST_ROOM: SizeRequirement = { minW: 2, minH: 1, minCells: 2 };
const TABLE_ROOM: SizeRequirement = { minW: 3, minH: 3, minCells: 9 };
/** Views that draw a series need a second cell; the others are one number or a ring. */
const SERIES_VIEWS: readonly string[] = ['bars', 'line'];

/** Whether a flag is on. */
export function isOn(options: WidgetOptions, key: string): boolean {
  return options[key] === true;
}

/** The definition of a widget. */
export function definitionOf(id: WidgetId): WidgetDefinition {
  return WIDGET_REGISTRY[id];
}

/** The widget's view: the saved one when this widget has it, otherwise its default. */
export function viewOf(widget: LayoutWidget): string | undefined {
  const { views } = definitionOf(widget.id);
  const saved = widget.view;
  if (saved !== undefined && views.includes(saved)) {
    return saved;
  }
  return views[0];
}

/** The widget's options: saved flags over the defaults. Unknown or non-boolean saved values are ignored. */
export function optionsOf(widget: LayoutWidget): WidgetOptions {
  const resolved: Record<string, boolean> = {};
  for (const option of definitionOf(widget.id).options) {
    const saved = widget.options?.[option.key];
    resolved[option.key] = typeof saved === 'boolean' ? saved : option.initial;
  }
  return resolved;
}

/** The room a widget needs for its view and options. */
export function requirementOf(widget: LayoutWidget): SizeRequirement {
  const { kind, views } = definitionOf(widget.id);
  const view = viewOf(widget);
  const options = optionsOf(widget);
  switch (kind) {
    case 'table':
      return TABLE_ROOM;
    case 'list':
      return isOn(options, 'compact') ? COMPACT_LIST_ROOM : LIST_ROOM;
    case 'action':
      return ONE_CELL;
    case 'detail':
      if (view === views[0]) {
        return isOn(options, 'compact') ? COMPACT_LIST_ROOM : DETAIL_ROOM;
      }
      return metricRoom(view, options);
    case 'metric':
      return metricRoom(view, options);
  }
}

function metricRoom(view: string | undefined, options: WidgetOptions): SizeRequirement {
  const needsSeries = view !== undefined && SERIES_VIEWS.includes(view);
  const needsCores = isOn(options, 'cores');
  return needsSeries || needsCores ? TWO_CELLS : ONE_CELL;
}

/** Whether a size shows the content without cutting it. */
export function fitsContent(size: WidgetSize, requirement: SizeRequirement): boolean {
  return (
    size.w >= requirement.minW &&
    size.h >= requirement.minH &&
    size.w * size.h >= requirement.minCells
  );
}

/**
 * The smallest growth of `size` that fits `requirement`, height first: a widget that needs more
 * room gets taller until the grid's limit, and only then wider (DESIGN §6).
 */
export function growToFit(size: WidgetSize, requirement: SizeRequirement): WidgetSize {
  let w = Math.min(Math.max(size.w, requirement.minW), GRID_COLUMNS);
  let h = Math.min(Math.max(size.h, requirement.minH), GRID_COLUMNS);
  while (w * h < requirement.minCells && (h < GRID_COLUMNS || w < GRID_COLUMNS)) {
    if (h < GRID_COLUMNS) {
      h += 1;
    } else {
      w += 1;
    }
  }
  return { w, h };
}
