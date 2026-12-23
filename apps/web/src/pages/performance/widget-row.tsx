import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';
import type { ReactNode } from 'react';

const COMPACT_PADDING = 0.25;
const ROW_PADDING = 1;

function rowSx(compact: boolean): SxProps<Theme> {
  return (theme) => ({
    display: 'flex',
    alignItems: 'center',
    // A part that does not fit beside the others moves to the next line instead of being cut.
    flexWrap: 'wrap',
    columnGap: 2,
    minWidth: 0,
    paddingBlock: compact ? COMPACT_PADDING : ROW_PADDING,
    typography: compact ? 'small' : 'body1',
    borderBlockEnd: `1px solid ${theme.vars.palette.tokens.line}`,
    '&:last-child': { borderBlockEnd: 0 },
  });
}

interface WidgetRowProps {
  readonly compact: boolean;
  readonly children: ReactNode;
}

/** One line of a list widget, with a hairline between lines (DESIGN §7, rule 4). */
export function WidgetRow({ compact, children }: WidgetRowProps): React.JSX.Element {
  return (
    <Box component="li" sx={rowSx(compact)}>
      {children}
    </Box>
  );
}

/** The list that holds widget rows. */
export function WidgetList({ children }: { readonly children: ReactNode }): React.JSX.Element {
  return (
    <Box component="ul" sx={{ listStyle: 'none', margin: 0, padding: 0, minWidth: 0 }}>
      {children}
    </Box>
  );
}
