// biome-ignore-all lint/style/noMagicNumbers: the tests spell out grid cells and sizes
import type { LayoutWidget } from '@deskpulse/shared/layouts/layout';
import { describe, expect, it } from 'vitest';

import {
  addWidget,
  decideResize,
  insertionIndex,
  mirrorColumn,
  moveTarget,
  moveWidget,
  type PlacedWidget,
  placeWidgets,
  readingOrder,
  removeWidget,
  reorder,
  resizeWidget,
  restoreWidget,
  sameLayout,
  setOption,
  setView,
} from '../../src/widgets/layout-model.js';

const widget = (id: LayoutWidget['id'], w: number, h: number): LayoutWidget => ({ id, w, h });
const ids = (widgets: readonly LayoutWidget[]): string[] => widgets.map((item) => item.id);

describe('placeWidgets', () => {
  it('places widgets left to right and wraps to the next row', () => {
    const placed = placeWidgets(
      [widget('cpu', 2, 1), widget('memory', 2, 1), widget('disk', 2, 1)],
      4,
    );

    expect(placed.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [2, 0],
      [0, 1],
    ]);
  });

  it('lets a tall widget hold its column while the next ones fill beside it', () => {
    const placed = placeWidgets(
      [widget('cpu', 1, 2), widget('memory', 1, 1), widget('disk', 1, 1)],
      2,
    );

    expect(placed.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
  });

  it('never places a widget before an earlier one', () => {
    const placed = placeWidgets(
      [widget('cpu', 3, 1), widget('memory', 2, 1), widget('disk', 1, 1)],
      4,
    );

    expect(placed.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [0, 1],
      [2, 1],
    ]);
  });

  it('squeezes a 4-wide widget into 2 columns', () => {
    const [only] = placeWidgets([widget('processes', 4, 3)], 2);

    expect(only).toMatchObject({ x: 0, y: 0, w: 2, h: 3 });
  });

  it('gives the same order back when sorted and placed again', () => {
    const widgets = [
      widget('cpu', 1, 2),
      widget('memory', 2, 1),
      widget('disk', 3, 1),
      widget('battery', 1, 1),
    ];
    const placed = placeWidgets(widgets, 4);

    const order = readingOrder(placed.map(({ widget: item, x, y }) => ({ id: item.id, x, y })));

    expect(order).toEqual(ids(widgets));
  });
});

describe('readingOrder', () => {
  it('sorts by row, then by column', () => {
    const order = readingOrder([
      { id: 'a', x: 2, y: 1 },
      { id: 'b', x: 3, y: 0 },
      { id: 'c', x: 0, y: 1 },
    ]);

    expect(order).toEqual(['b', 'c', 'a']);
  });
});

describe('mirrorColumn', () => {
  it('flips a column inside the grid and flipping twice is a no-op', () => {
    expect(mirrorColumn(0, 1, 4)).toBe(3);
    expect(mirrorColumn(1, 2, 4)).toBe(1);
    expect(mirrorColumn(mirrorColumn(2, 2, 4), 2, 4)).toBe(2);
  });
});

describe('reorder', () => {
  it('follows the new order and keeps hidden widgets where they were', () => {
    const widgets = [widget('cpu', 1, 1), widget('network', 2, 1), widget('memory', 1, 1)];

    const result = reorder(widgets, ['memory', 'cpu']);

    expect(ids(result)).toEqual(['memory', 'network', 'cpu']);
  });
});

describe('add, remove and restore', () => {
  it('adds a widget at its default size', () => {
    const result = addWidget([], 'network');

    expect(result).toEqual([{ id: 'network', w: 2, h: 1 }]);
  });

  it('does not add a widget twice', () => {
    expect(addWidget([widget('cpu', 1, 1)], 'cpu')).toEqual([widget('cpu', 1, 1)]);
  });

  it('adds at an index', () => {
    const result = addWidget([widget('cpu', 1, 1), widget('disk', 1, 1)], 'memory', 1);

    expect(ids(result)).toEqual(['cpu', 'memory', 'disk']);
  });

  it('removes a widget and remembers where it was', () => {
    const { widgets, removed } = removeWidget(
      [widget('cpu', 1, 1), widget('memory', 1, 1), widget('disk', 1, 1)],
      'memory',
    );

    expect(ids(widgets)).toEqual(['cpu', 'disk']);
    expect(removed).toEqual({ widget: widget('memory', 1, 1), index: 1 });
  });

  it('reports nothing removed for a widget that is not there', () => {
    expect(removeWidget([], 'cpu').removed).toBeUndefined();
  });

  it('undoes a removal into the same place', () => {
    const before = [widget('cpu', 1, 1), widget('memory', 1, 1), widget('disk', 1, 1)];
    const { widgets, removed } = removeWidget(before, 'memory');

    const restored = restoreWidget(
      widgets,
      removed ?? { widget: widget('memory', 1, 1), index: 0 },
    );

    expect(restored).toEqual(before);
  });

  it('does not restore a widget that was added again', () => {
    const current = [widget('memory', 1, 1)];

    expect(restoreWidget(current, { widget: widget('memory', 2, 2), index: 0 })).toEqual(current);
  });
});

describe('moveWidget and resizeWidget', () => {
  it('moves a widget to an index', () => {
    const result = moveWidget(
      [widget('cpu', 1, 1), widget('memory', 1, 1), widget('disk', 1, 1)],
      'cpu',
      2,
    );

    expect(ids(result)).toEqual(['memory', 'disk', 'cpu']);
  });

  it('keeps a size inside the 1 to 4 cells of the grid', () => {
    const result = resizeWidget([widget('cpu', 1, 1)], 'cpu', { w: 9, h: 0 });

    expect(result).toEqual([widget('cpu', 4, 1)]);
  });
});

describe('setView and setOption', () => {
  it('saves a non-default view, drops the default one and keeps the grown size', () => {
    const lined = setView([widget('cpu', 1, 1)], 'cpu', 'line');
    const back = setView(lined, 'cpu', 'ring');

    expect(lined[0]?.view).toBe('line');
    expect(back[0]).toEqual({ id: 'cpu', w: 1, h: 2 });
  });

  it('grows a widget, height first, when its new view needs more room', () => {
    const [bars] = setView([widget('cpu', 1, 1)], 'cpu', 'bars');

    expect(bars).toMatchObject({ w: 1, h: 2 });
  });

  it('grows a widget when an option needs more room', () => {
    const [cores] = setOption([widget('cpu', 1, 1)], 'cpu', 'cores', true);

    expect(cores).toEqual({ id: 'cpu', w: 1, h: 2, options: { cores: true } });
  });

  it('does not save an option that is back at its default', () => {
    const on = setOption([widget('cpu', 1, 1)], 'cpu', 'title', false);
    const off = setOption(on, 'cpu', 'title', true);

    expect(on[0]?.options).toEqual({ title: false });
    expect(off[0]?.options).toBeUndefined();
  });

  it('ignores an option the widget does not have', () => {
    const widgets = [widget('cpu', 1, 1)];

    expect(setOption(widgets, 'cpu', 'compact', true)).toEqual(widgets);
  });
});

describe('moveTarget', () => {
  const placed = placeWidgets(
    [widget('cpu', 2, 1), widget('memory', 2, 1), widget('disk', 2, 1), widget('battery', 2, 1)],
    4,
  );

  it('moves to the previous and next place in reading order', () => {
    expect(moveTarget(placed, 'memory', 'previous')).toBe(0);
    expect(moveTarget(placed, 'memory', 'next')).toBe(2);
    expect(moveTarget(placed, 'cpu', 'previous')).toBeUndefined();
    expect(moveTarget(placed, 'battery', 'next')).toBeUndefined();
  });

  it('moves to the widget above or below', () => {
    expect(moveTarget(placed, 'disk', 'up')).toBe(0);
    expect(moveTarget(placed, 'cpu', 'down')).toBe(2);
    expect(moveTarget(placed, 'cpu', 'up')).toBeUndefined();
    expect(moveTarget(placed, 'disk', 'down')).toBeUndefined();
  });
});

describe('insertionIndex', () => {
  it('puts a dropped widget before the first one that starts after the cell', () => {
    const placed = placeWidgets(
      [widget('cpu', 2, 1), widget('memory', 2, 1), widget('disk', 2, 1)],
      4,
    );

    expect(insertionIndex(placed, 0, 0)).toBe(0);
    expect(insertionIndex(placed, 1, 0)).toBe(1);
    expect(insertionIndex(placed, 3, 5)).toBe(3);
  });
});

describe('sameLayout', () => {
  it('ignores the order of option keys but not of widgets', () => {
    const a = [{ id: 'cpu', w: 1, h: 1, options: { cores: true, title: false } } as const];
    const b = [{ id: 'cpu', w: 1, h: 1, options: { title: false, cores: true } } as const];

    expect(sameLayout(a, b)).toBe(true);
    expect(
      sameLayout(
        [widget('cpu', 1, 1), widget('disk', 1, 1)],
        [widget('disk', 1, 1), widget('cpu', 1, 1)],
      ),
    ).toBe(false);
  });
});

describe('decideResize', () => {
  const shownAt = (widget: LayoutWidget, columns: number): PlacedWidget => {
    const [item] = placeWidgets([widget], columns);
    if (item === undefined) {
      throw new Error('nothing placed');
    }
    return item;
  };

  it('takes a size the content fits', () => {
    const shown = shownAt({ id: 'cpu', w: 1, h: 1 }, 4);

    expect(decideResize(shown, { w: 2, h: 1 }, 4)).toEqual({
      type: 'resize',
      size: { w: 2, h: 1 },
    });
  });

  it('refuses a size that would cut the content', () => {
    const shown = shownAt({ id: 'needs-attention', w: 4, h: 1 }, 4);

    expect(decideResize(shown, { w: 1, h: 1 }, 4)).toEqual({ type: 'refused' });
  });

  it('keeps a saved width that was only squeezed to the columns', () => {
    const shown = shownAt({ id: 'cpu', w: 4, h: 1 }, 2);

    expect(decideResize(shown, { w: 2, h: 2 }, 2)).toEqual({
      type: 'resize',
      size: { w: 4, h: 2 },
    });
  });

  it('steps from the drawn width in a small window', () => {
    const shown = shownAt({ id: 'cpu', w: 4, h: 1 }, 2);

    expect(decideResize(shown, { w: 1, h: 1 }, 2)).toEqual({
      type: 'resize',
      size: { w: 1, h: 1 },
    });
  });

  it('changes nothing beyond the last column', () => {
    expect(decideResize(shownAt({ id: 'cpu', w: 2, h: 1 }, 2), { w: 3, h: 1 }, 2)).toEqual({
      type: 'unchanged',
    });
    expect(decideResize(shownAt({ id: 'cpu', w: 4, h: 1 }, 4), { w: 5, h: 1 }, 4)).toEqual({
      type: 'unchanged',
    });
  });
});
