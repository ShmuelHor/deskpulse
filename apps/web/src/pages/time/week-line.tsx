import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import { LineChart } from '@mui/x-charts/LineChart';

import { formatDuration, formatNarrowWeekday, formatWeekday } from './format.js';

export interface LineSeries {
  readonly label: string;
  /** Seconds per day; `null` for a day that has not happened. */
  readonly data: readonly (number | null)[];
  /** The series drawn in the accent; the other is quiet. */
  readonly current: boolean;
}

interface WeekLineProps {
  readonly dates: readonly string[];
  readonly series: readonly LineSeries[];
  /** What the chart shows, for a screen reader. */
  readonly description: string;
  readonly language: string;
  /** A one-column tile, where only one-letter day names fit all seven. */
  readonly narrow: boolean;
}

/** Room for half of the first and last day names. */
const CHART_MARGIN_PX = 18;
const X_AXIS_PX = 22;
const NARROW_MARGIN_PX = 8;

/** A week as lines, one point per day. The time axis runs left to right in both languages. */
export function WeekLine({
  dates,
  series,
  description,
  language,
  narrow,
}: WeekLineProps): React.JSX.Element {
  const theme = useTheme();
  return (
    <Box
      role="img"
      aria-label={description}
      // Inline, because the right-to-left style plugin would flip `direction` in `sx`.
      style={{ direction: 'ltr' }}
      sx={{ flexGrow: 1, minHeight: 0, position: 'relative' }}
    >
      <Box sx={{ position: 'absolute', inset: 0 }}>
        <LineChart
          hideLegend
          skipAnimation
          margin={narrow ? NARROW_MARGIN_PX : CHART_MARGIN_PX}
          xAxis={[
            {
              scaleType: 'point',
              // The dates, not their names: one-letter names repeat, and a scale needs unique points.
              data: [...dates],
              valueFormatter: (date: string): string =>
                (narrow ? formatNarrowWeekday : formatWeekday)(date, language),
              tickLabelInterval: (): boolean => true,
              height: X_AXIS_PX,
              disableTicks: true,
              disableLine: true,
            },
          ]}
          yAxis={[{ position: 'none', min: 0 }]}
          series={series.map((line) => ({
            label: line.label,
            data: [...line.data],
            color: line.current
              ? theme.vars.palette.tokens.accent
              : theme.vars.palette.tokens.muted,
            showMark: false,
            curve: 'linear',
            valueFormatter: (value: number | null): string =>
              value === null ? '' : formatDuration(value, language),
          }))}
        />
      </Box>
    </Box>
  );
}
