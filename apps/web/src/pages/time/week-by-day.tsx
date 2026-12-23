import type { WeekReport } from '@deskpulse/shared/reports';
import Box from '@mui/material/Box';
import type { CSSObject } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import type { WidgetRenderProps } from '../../widgets/widget-types.js';
import { BarRows } from './bar-rows.js';
import { Columns } from './columns.js';
import { Figure } from './figure.js';
import { formatDuration, formatLongWeekday, formatPercent, formatWeekday } from './format.js';
import { Ring } from './ring.js';
import { COMPACT_ROW_PX } from './rows-that-fit.js';
import { changeSoFar, type DayPair, dailyAverage, dayPairs } from './week.js';
import { WeekLine } from './week-line.js';

/** A smaller difference would read as 0:00. */
const SECONDS_PER_MINUTE = 60;

interface WeekByDayProps extends WidgetRenderProps {
  readonly week: WeekReport;
  readonly previous: WeekReport;
  readonly todayIndex: number;
}

/** This week day by day, against the same days of last week. */
export function WeekByDay({
  week,
  previous,
  todayIndex,
  view,
  size,
}: WeekByDayProps): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const language = i18n.language;
  const days = dayPairs(week, previous, todayIndex);
  const total = week.summary.totalSeconds;
  const previousTotal = previous.summary.totalSeconds;
  const duration = (seconds: number): string => formatDuration(seconds, language);
  const change = changeSoFar(days);
  const changeText =
    change === undefined
      ? t('week.noComparison')
      : Math.abs(change) < SECONDS_PER_MINUTE
        ? t('week.same')
        : t(change < 0 ? 'week.less' : 'week.more', { time: duration(Math.abs(change)) });

  const average = t('week.average', { time: duration(dailyAverage(total, todayIndex)) });

  if (total === 0 && previousTotal === 0) {
    return <Typography variant="small">{t('empty')}</Typography>;
  }
  if (view === 'number') {
    return <Figure value={duration(total)} caption={changeText} />;
  }
  if (view === 'ring') {
    return previousTotal === 0 ? (
      <Ring share={0} value={duration(total)} caption={t('week.noComparison')} />
    ) : (
      <Ring
        share={total / previousTotal}
        value={formatPercent(total / previousTotal, language)}
        caption={t('week.ofLast')}
      />
    );
  }
  if (view === 'bars') {
    const max = Math.max(total, previousTotal);
    return (
      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <BarRows
          rowPx={COMPACT_ROW_PX}
          rows={[
            { key: 'this', label: t('week.this'), value: duration(total), current: true },
            { key: 'last', label: t('week.last'), value: duration(previousTotal), current: false },
          ].map((row, index) => ({
            ...row,
            share: (index === 0 ? total : previousTotal) / max,
          }))}
        />
      </Box>
    );
  }
  if (view === 'line') {
    return (
      <>
        <WeekLine
          language={language}
          description={t('week.lineDescription')}
          dates={days.map((day) => day.date)}
          series={[
            { label: t('week.last'), data: days.map((d) => d.previousSeconds), current: false },
            {
              label: t('week.this'),
              data: days.map((d) => (d.isFuture ? null : d.seconds)),
              current: true,
            },
          ]}
        />
        <Footer average={average} />
      </>
    );
  }
  const value = (day: DayPair): string => (day.isFuture ? '–' : duration(day.seconds));
  return (
    <>
      <Columns
        ltr
        columns={days.map((day) => ({
          key: day.date,
          label: day.isToday ? t('week.today') : formatWeekday(day.date, language),
          value: value(day),
          amount: day.seconds,
          previous: day.previousSeconds,
          current: day.isToday,
          description: t('week.day', {
            day: formatLongWeekday(day.date, language),
            time: value(day),
            previous: duration(day.previousSeconds),
          }),
        }))}
      />
      {size.h > 1 && change !== undefined && (
        <Typography variant="label" noWrap sx={{ textAlign: 'center' }}>
          {changeText}
        </Typography>
      )}
      <Footer average={average} />
    </>
  );
}

/** Which color is which week, and the daily average. */
function Footer({ average }: { readonly average: string }): React.JSX.Element {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        columnGap: 3,
        marginBlockStart: 1,
      }}
    >
      <Legend />
      <Typography variant="label" noWrap>
        {average}
      </Typography>
    </Box>
  );
}

/** Which color is which week. */
function Legend(): React.JSX.Element {
  const { t } = useTranslation('time');
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', gap: 3 }}>
      {(['this', 'last'] as const).map((which) => (
        <Box key={which} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box
            aria-hidden
            sx={(theme): CSSObject => ({
              width: theme.spacing(2),
              height: theme.spacing(2),
              borderRadius: `${theme.radii.pill}px`,
              backgroundColor:
                which === 'this'
                  ? theme.vars.palette.tokens.muted
                  : theme.vars.palette.tokens.track,
            })}
          />
          <Typography variant="label" noWrap>
            {t(`week.${which}`)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
