import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

const BOX = 100;
const STROKE = 9;
/** A longer number, such as `12,000%`, is set smaller so it stays inside the ring. */
const LONG_VALUE_LENGTH = 3;
const RADIUS = (BOX - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface RingProps {
  /** Between 0 and 1; more than 1 draws a full ring. */
  readonly share: number;
  /** The number in the middle. */
  readonly value: string;
  readonly caption: string;
}

/** A ring filled to a share, with its number inside and a caption under it. */
export function Ring({ share, value, caption }: RingProps): React.JSX.Element {
  const theme = useTheme();
  const filled = Math.min(Math.max(share, 0), 1) * CIRCUMFERENCE;
  const circle = { cx: BOX / 2, cy: BOX / 2, r: RADIUS, fill: 'none', strokeWidth: STROKE };
  return (
    <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ flexGrow: 1, minHeight: 0, position: 'relative' }}>
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${BOX} ${BOX}`}
          width="100%"
          height="100%"
          style={{ position: 'absolute', inset: 0 }}
        >
          <circle {...circle} stroke={theme.vars.palette.tokens.track} />
          <circle
            {...circle}
            stroke={theme.vars.palette.tokens.ring}
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
            transform={`rotate(-90 ${BOX / 2} ${BOX / 2})`}
          />
        </svg>
        <Typography
          variant={value.length > LONG_VALUE_LENGTH ? 'small' : 'number'}
          sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}
        >
          {value}
        </Typography>
      </Box>
      <Typography variant="small" noWrap title={caption} sx={{ textAlign: 'center' }}>
        <bdi>{caption}</bdi>
      </Typography>
    </Box>
  );
}
