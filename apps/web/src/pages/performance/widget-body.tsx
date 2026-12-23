import Box from '@mui/material/Box';
import type { ReactNode, Ref } from 'react';

interface WidgetBodyProps {
  readonly children: ReactNode;
  /** For `useFit`, which keeps the content inside this box. */
  readonly ref?: Ref<HTMLDivElement>;
}

/** The frame of a widget body: a box of the tile's height that its content must fit in. */
export function WidgetBody({ children, ref }: WidgetBodyProps): React.JSX.Element {
  return (
    <Box
      ref={ref}
      sx={{
        flexGrow: 1,
        minHeight: 0,
        minWidth: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        overflowWrap: 'anywhere',
        // Children keep their height, so what does not fit is measured, not squeezed.
        '& > *': { flexShrink: 0 },
      }}
    >
      {children}
    </Box>
  );
}
