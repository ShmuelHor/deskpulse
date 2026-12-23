import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';

function guidesSx(columns: number, rowHeight: number, gap: number): SxProps<Theme> {
  return (theme) => ({
    position: 'absolute',
    insetBlockStart: 0,
    insetInline: 0,
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    gridAutoRows: `${rowHeight}px`,
    gap: `${gap}px`,
    pointerEvents: 'none',
    '& > span': {
      border: `1px dashed ${theme.vars.palette.tokens.line}`,
      backgroundColor: theme.vars.palette.tokens.track,
      borderRadius: `${theme.radii.tile}px`,
    },
  });
}

export interface GridGuidesProps {
  readonly columns: number;
  readonly rows: number;
  readonly rowHeight: number;
  readonly gap: number;
}

/** The cells behind the tiles in edit mode (DESIGN §6). Decoration only. */
export function GridGuides({ columns, rows, rowHeight, gap }: GridGuidesProps): React.JSX.Element {
  return (
    <Box aria-hidden data-testid="grid-guides" sx={guidesSx(columns, rowHeight, gap)}>
      {Array.from({ length: columns * rows }, (_, cell) => `cell-${cell}`).map((cell) => (
        <span key={cell} />
      ))}
    </Box>
  );
}
