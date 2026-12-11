import type { MoveDirection } from './layout-model.js';

/** What a key does to a focused widget in edit mode (DESIGN §6). */
export type KeyCommand =
  | { readonly type: 'move'; readonly direction: MoveDirection }
  | { readonly type: 'resize'; readonly dw: number; readonly dh: number }
  | { readonly type: 'remove' }
  | { readonly type: 'menu' }
  | { readonly type: 'close' };

export interface KeyInput {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly rtl: boolean;
}

/**
 * Arrows move, Shift + arrows resize, Delete removes, Enter opens the options and Escape closes.
 * Left and right mirror in a right-to-left page: the end edge of the page is on the left.
 */
export function commandForKey({ key, shiftKey, rtl }: KeyInput): KeyCommand | undefined {
  switch (key) {
    case 'ArrowRight':
      return horizontal(shiftKey, rtl ? -1 : 1);
    case 'ArrowLeft':
      return horizontal(shiftKey, rtl ? 1 : -1);
    case 'ArrowDown':
      return shiftKey ? { type: 'resize', dw: 0, dh: 1 } : { type: 'move', direction: 'down' };
    case 'ArrowUp':
      return shiftKey ? { type: 'resize', dw: 0, dh: -1 } : { type: 'move', direction: 'up' };
    case 'Delete':
    case 'Backspace':
      return { type: 'remove' };
    case 'Enter':
      return { type: 'menu' };
    case 'Escape':
      return { type: 'close' };
    default:
      return undefined;
  }
}

/** `toward` is 1 for the end of the line and -1 for its start. */
function horizontal(resize: boolean, toward: 1 | -1): KeyCommand {
  if (resize) {
    return { type: 'resize', dw: toward, dh: 0 };
  }
  return { type: 'move', direction: toward === 1 ? 'next' : 'previous' };
}
