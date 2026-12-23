import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

interface FigureProps {
  readonly value: string;
  readonly caption: string;
}

/** One number and the sentence that says what it is, centered in the tile. */
export function Figure({ value, caption }: FigureProps): React.JSX.Element {
  return (
    <Box
      sx={{
        flexGrow: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
      }}
    >
      <Typography variant="hero" sx={{ flexShrink: 0 }}>
        {value}
      </Typography>
      <Typography
        variant="small"
        title={caption}
        // A sentence wraps; only a very long app name is cut, after the second line.
        sx={{
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          overflowWrap: 'anywhere',
          flexShrink: 0,
          maxInlineSize: '100%',
        }}
      >
        <bdi>{caption}</bdi>
      </Typography>
    </Box>
  );
}
