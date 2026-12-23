// biome-ignore-all lint/style/noMagicNumbers: the tests spell out grid cells and sizes
import { WIDGET_PAGES, type WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import { describe, expect, it } from 'vitest';

import { DEFAULT_WIDGETS, defaultLayout } from '../../src/widgets/default-layouts.js';
import {
  definitionOf,
  fitsContent,
  growToFit,
  optionsOf,
  requirementOf,
  viewOf,
  WIDGET_REGISTRY,
} from '../../src/widgets/widget-registry.js';

const catalog = Object.keys(WIDGET_PAGES) as WidgetId[];

describe('the registry', () => {
  it('describes every widget of the shared catalog and nothing else', () => {
    expect(Object.keys(WIDGET_REGISTRY).toSorted()).toEqual(catalog.toSorted());
  });

  it('keeps default sizes inside the grid', () => {
    for (const id of catalog) {
      const { w, h } = definitionOf(id).defaultSize;
      expect(w).toBeGreaterThanOrEqual(1);
      expect(w).toBeLessThanOrEqual(4);
      expect(h).toBeGreaterThanOrEqual(1);
      expect(h).toBeLessThanOrEqual(4);
    }
  });

  it('shows every widget at its default size without cutting its content', () => {
    for (const id of catalog) {
      const widget = { id, ...definitionOf(id).defaultSize };
      expect(fitsContent(widget, requirementOf(widget))).toBe(true);
    }
  });

  it('uses option keys that the layout contract accepts', () => {
    for (const id of catalog) {
      for (const { key } of definitionOf(id).options) {
        expect(key).toMatch(/^[a-z][a-zA-Z0-9-]{0,31}$/u);
      }
    }
  });
});

describe('default layouts', () => {
  it.each(Object.entries(DEFAULT_WIDGETS))('offers only widgets that belong on %s', (page, ids) => {
    for (const id of ids) {
      expect(WIDGET_PAGES[id] as readonly string[]).toContain(page);
    }
  });

  it('starts the Control page with the widgets of SPEC 6.2, in order', () => {
    expect(defaultLayout('control', new Set()).widgets.map((item) => item.id)).toEqual([
      'cpu',
      'memory',
      'disk',
      'battery',
      'load-today',
      'needs-attention',
      'active-time',
      'network',
      'focus',
    ]);
  });

  it('leaves out widgets the computer cannot support', () => {
    const layout = defaultLayout('control', new Set<WidgetId>(['battery', 'network']));

    expect(layout.widgets.map((item) => item.id)).not.toContain('battery');
    expect(layout.widgets.map((item) => item.id)).not.toContain('network');
  });
});

describe('views and options', () => {
  it('falls back to the default view for an unknown saved one', () => {
    expect(viewOf({ id: 'cpu', w: 1, h: 1, view: 'waves' })).toBe('ring');
    expect(viewOf({ id: 'network', w: 2, h: 1 })).toBe('line');
    expect(viewOf({ id: 'docker', w: 2, h: 2 })).toBeUndefined();
  });

  it('puts saved flags over the defaults and ignores other values', () => {
    const options = optionsOf({
      id: 'cpu',
      w: 1,
      h: 1,
      options: { cores: true, title: 'no', bogus: true },
    });

    expect(options).toEqual({ title: true, cores: true });
  });
});

describe('content-aware sizing', () => {
  it('needs two cells for a line, and one for a ring', () => {
    expect(requirementOf({ id: 'cpu', w: 1, h: 1, view: 'line' }).minCells).toBe(2);
    expect(requirementOf({ id: 'cpu', w: 1, h: 1 }).minCells).toBe(1);
  });

  it('needs less room for a compact list', () => {
    const normal = requirementOf({ id: 'docker', w: 2, h: 2 });
    const compact = requirementOf({ id: 'docker', w: 2, h: 2, options: { compact: true } });

    expect(fitsContent({ w: 2, h: 1 }, normal)).toBe(false);
    expect(fitsContent({ w: 2, h: 1 }, compact)).toBe(true);
  });

  it('rejects a size that cuts the content', () => {
    expect(fitsContent({ w: 2, h: 2 }, requirementOf({ id: 'processes', w: 4, h: 4 }))).toBe(false);
  });

  it('grows height first and only then width', () => {
    expect(growToFit({ w: 1, h: 1 }, { minW: 1, minH: 1, minCells: 2 })).toEqual({ w: 1, h: 2 });
    expect(growToFit({ w: 1, h: 4 }, { minW: 1, minH: 1, minCells: 8 })).toEqual({ w: 2, h: 4 });
  });

  it('never grows past the grid', () => {
    expect(growToFit({ w: 1, h: 1 }, { minW: 9, minH: 9, minCells: 99 })).toEqual({ w: 4, h: 4 });
  });
});
