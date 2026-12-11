import type { Layout, LayoutWidget } from '@deskpulse/shared/layouts/layout';
import { LAYOUT_VERSION } from '@deskpulse/shared/layouts/layout';
import type { LayoutPage, WidgetId } from '@deskpulse/shared/layouts/widget-catalog';

import { definitionOf } from './widget-registry.js';

/** The widgets each page starts with, in order (SPEC §6.2). Sizes come from the registry. */
export const DEFAULT_WIDGETS: Readonly<Record<LayoutPage, readonly WidgetId[]>> = {
  control: [
    'cpu',
    'memory',
    'disk',
    'battery',
    'load-today',
    'needs-attention',
    'active-time',
    'network',
    'focus',
  ],
  time: ['week-by-day', 'by-app', 'focus-week'],
  performance: ['slowdowns-today', 'heat-memory', 'battery-detail', 'power'],
  processes: ['processes'],
  maintenance: ['disk-space', 'cleanup', 'update-details', 'startup-apps'],
  focus: ['start-focus', 'last-focus', 'profiles', 'held-alerts'],
};

/** A widget at its default size, view and options. */
export function newWidget(id: WidgetId): LayoutWidget {
  const { w, h } = definitionOf(id).defaultSize;
  return { id, w, h };
}

/**
 * A page's default layout: its default widgets minus the ones this computer cannot support
 * (SPEC §6.2). Shown when the user never arranged the page, and restored by "reset".
 */
export function defaultLayout(page: LayoutPage, unavailable: ReadonlySet<WidgetId>): Layout {
  const widgets = DEFAULT_WIDGETS[page].filter((id) => !unavailable.has(id)).map(newWidget);
  return { version: LAYOUT_VERSION, widgets };
}
