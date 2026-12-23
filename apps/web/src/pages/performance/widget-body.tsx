import Box from '@mui/material/Box';
import type { ReactNode } from 'react';

/** The frame of a widget body. It scrolls rather than cuts, should a long line wrap further than planned. */
export function WidgetBody({ children }: { readonly children: ReactNode }): React.JSX.Element {
  return (
    <Box
      sx={{
        flexGrow: 1,
        minHeight: 0,
        minWidth: 0,
        overflow: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </Box>
  );
}
