import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';
import type { HTMLAttributes, Ref } from 'react';
import type { ResizeHandleAxis } from 'react-grid-layout';

const CORNER_INSET = 6;
const CORNER_SIZE = 16;
const CORNER_LINE = '2px';

function cornerSx(rtl: boolean): SxProps<Theme> {
  return (theme) => ({
    position: 'absolute',
    insetBlockEnd: CORNER_INSET,
    insetInlineEnd: CORNER_INSET,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    cursor: rtl ? 'nesw-resize' : 'nwse-resize',
    borderBlockEnd: `${CORNER_LINE} solid ${theme.vars.palette.tokens.accent}`,
    borderInlineEnd: `${CORNER_LINE} solid ${theme.vars.palette.tokens.accent}`,
    borderEndEndRadius: 4,
    touchAction: 'none',
  });
}

export interface ResizeCornerProps extends HTMLAttributes<HTMLSpanElement> {
  readonly axis: ResizeHandleAxis;
  readonly rtl: boolean;
  readonly innerRef: Ref<HTMLElement>;
}

/**
 * The resize handle in the corner at the end of the bottom edge: bottom-right in English,
 * bottom-left in Hebrew. The library clones it with its pointer handlers, so every other prop
 * has to reach the element, and its class keeps a press on it from starting a tile drag.
 */
export function ResizeCorner({
  axis,
  rtl,
  innerRef,
  ...handlers
}: ResizeCornerProps): React.JSX.Element {
  return (
    <Box
      component="span"
      {...handlers}
      className={`react-resizable-handle react-resizable-handle-${axis}`}
      ref={innerRef}
      data-axis={axis}
      sx={cornerSx(rtl)}
    />
  );
}
