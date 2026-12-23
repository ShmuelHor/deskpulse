import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import type { ReactNode } from 'react';

import type { WidgetOptions, WidgetSize } from './widget-registry.js';

/** What the grid hands a widget body when it draws it. */
export interface WidgetRenderProps {
  readonly id: WidgetId;
  /** The chosen view, or undefined for a widget that has one look. */
  readonly view: string | undefined;
  /** The widget's flags: saved options over their defaults. */
  readonly options: WidgetOptions;
  /** The size the tile has now, in cells. */
  readonly size: WidgetSize;
  readonly editing: boolean;
}

/**
 * What a page knows about one widget: its data state and how to draw it. The grid draws the
 * frame, the title, the skeleton and the error message; the page only draws the content.
 */
export type WidgetSource =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly onRetry: () => void }
  | {
      readonly status: 'ready';
      /** The widget's body. It fills the tile and must not cut its content (the registry sets the minimum size). */
      readonly render: (props: WidgetRenderProps) => ReactNode;
      /** One muted line next to the title, such as "2 slowdowns, both while Chrome was running". */
      readonly note?: string;
    };

/**
 * The widgets a page can draw. A widget the page has no source for is neither shown nor
 * offered in the add drawer, so a page can ship before every widget of its catalog.
 */
export type WidgetSources = Readonly<Partial<Record<WidgetId, WidgetSource>>>;
