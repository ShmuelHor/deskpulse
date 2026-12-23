import type { WeekReport } from '@deskpulse/shared/reports';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { isOn } from '../../widgets/widget-registry.js';
import type { WidgetRenderProps } from '../../widgets/widget-types.js';
import { BarRows } from './bar-rows.js';
import { formatDuration, formatLongWeekday } from './format.js';
import { COMPACT_ROW_PX, ROW_PX, rowsThatFit } from './rows-that-fit.js';

interface FocusWeekProps extends WidgetRenderProps {
  readonly week: WeekReport;
  readonly todayIndex: number;
}

/** The longest stretch without a break on each day of the week, newest first. */
export function FocusWeek({ week, todayIndex, size, options }: FocusWeekProps): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const days = week.days
    .map((day, index) => ({ day, index }))
    .filter(({ day, index }) => index <= todayIndex && day.longestFocusStreakSeconds > 0)
    .reverse();
  if (days.length === 0) {
    return <Typography variant="small">{t('focus.empty')}</Typography>;
  }
  const rowPx = isOn(options, 'compact') ? COMPACT_ROW_PX : ROW_PX;
  // Every day of the week is shown: a tile too short for one column gets two.
  const columns = days.length > rowsThatFit(size.h, rowPx) ? 2 : 1;
  return (
    <BarRows
      rowPx={rowPx}
      columns={columns}
      rows={days.map(({ day, index }) => ({
        key: day.date,
        label: index === todayIndex ? t('week.today') : formatLongWeekday(day.date, i18n.language),
        value: formatDuration(day.longestFocusStreakSeconds, i18n.language),
        current: index === todayIndex,
      }))}
    />
  );
}
