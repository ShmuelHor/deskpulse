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

interface WeekData {
  readonly days: readonly DayPair[];
  readonly total: number;
  readonly previousTotal: number;
  readonly hasPrevious: boolean;
}

interface WeekByDayProps extends WidgetRenderProps {
  readonly week: WeekReport;
  readonly previous: WeekReport;
  readonly todayIndex: number;
}

/** This week day by day, against the same days of last week. */
export function WeekByDay(props: WeekByDayProps): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const { week, previous, todayIndex, view } = props;
  const data: WeekData = {
    days: dayPairs(week, previous, todayIndex),
    total: week.summary.totalSeconds,
    previousTotal: previous.summary.totalSeconds,
    // The reports answer a week with nothing recorded as zeros: nothing to compare with.
    hasPrevious: previous.summary.totalSeconds > 0,
  };
  const duration = (seconds: number): string => formatDuration(seconds, i18n.language);
  const average = t('week.average', { time: duration(dailyAverage(data.total, todayIndex)) });
  const change = changeSoFar(data.days);
  let changeText = t('week.noComparison');
  if (change !== undefined) {
    changeText =
      Math.abs(change) < SECONDS_PER_MINUTE
        ? t('week.same')
        : t(change < 0 ? 'week.less' : 'week.more', { time: duration(Math.abs(change)) });
  }

  if (data.total === 0 && !data.hasPrevious) {
    return <Typography variant="small">{t('empty')}</Typography>;
  }
  if (view === 'number') {
    return <Figure value={duration(data.total)} caption={changeText} />;
  }
  if (view === 'ring') {
    return <WeekRing {...data} />;
  }
  if (view === 'bars') {
    return <WeekTotals {...data} narrow={props.size.w === 1} />;
  }
  if (view === 'line') {
    return <WeekLines {...data} average={average} narrow={props.size.w === 1} />;
  }
  const comparison = props.size.h > 1 && (change !== undefined || !data.hasPrevious);
  return <WeekColumns {...data} average={average} comparison={comparison ? changeText : ''} />;
}

/** The week so far as a share of the whole week before. */
function WeekRing({ total, previousTotal, hasPrevious }: WeekData): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  if (!hasPrevious) {
    return (
      <Ring
        share={0}
        value={formatDuration(total, i18n.language)}
        caption={t('week.noComparison')}
      />
    );
  }
  const share = total / previousTotal;
  return (
    <Ring share={share} value={formatPercent(share, i18n.language)} caption={t('week.ofLast')} />
  );
}

/** The two weeks' totals as two bars. */
function WeekTotals({
  total,
  previousTotal,
  hasPrevious,
  narrow,
}: WeekData & { readonly narrow: boolean }): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const max = Math.max(total, previousTotal);
  return (
    <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <BarRows
        rowPx={COMPACT_ROW_PX}
        stacked={narrow}
        rows={[
          {
            key: 'this',
            label: t('week.this'),
            value: formatDuration(total, i18n.language),
            share: total / max,
            current: true,
          },
          {
            key: 'last',
            label: t('week.last'),
            value: hasPrevious ? formatDuration(previousTotal, i18n.language) : '–',
            share: previousTotal / max,
            current: false,
          },
        ]}
      />
    </Box>
  );
}

function WeekLines({
  days,
  hasPrevious,
  average,
  narrow,
}: WeekData & { readonly average: string; readonly narrow: boolean }): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const thisWeek = {
    label: t('week.this'),
    data: days.map((day) => (day.isFuture ? null : day.seconds)),
    current: true,
  };
  const lastWeek = {
    label: t('week.last'),
    data: days.map((day) => day.previousSeconds),
    current: false,
  };
  return (
    <>
      <WeekLine
        language={i18n.language}
        narrow={narrow}
        description={t('week.lineDescription')}
        dates={days.map((day) => day.date)}
        series={hasPrevious ? [lastWeek, thisWeek] : [thisWeek]}
      />
      <Footer average={average} hasPrevious={hasPrevious} />
    </>
  );
}

interface WeekColumnsProps extends WeekData {
  readonly average: string;
  /** The change against last week in words, or empty when the tile has no room for it. */
  readonly comparison: string;
}

/** A pair of columns per day, the default view. */
function WeekColumns({
  days,
  hasPrevious,
  average,
  comparison,
}: WeekColumnsProps): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const value = (day: DayPair): string =>
    day.isFuture ? '–' : formatDuration(day.seconds, i18n.language);
  return (
    <>
      <Columns
        ltr
        columns={days.map((day) => ({
          key: day.date,
          label: day.isToday ? t('week.today') : formatWeekday(day.date, i18n.language),
          value: value(day),
          amount: day.seconds,
          ...(hasPrevious && { previous: day.previousSeconds }),
          current: day.isToday,
          description: t(hasPrevious ? 'week.day' : 'week.dayAlone', {
            day: formatLongWeekday(day.date, i18n.language),
            time: value(day),
            previous: formatDuration(day.previousSeconds, i18n.language),
          }),
        }))}
      />
      {comparison !== '' && (
        <Typography variant="label" noWrap sx={{ textAlign: 'center' }}>
          {comparison}
        </Typography>
      )}
      <Footer average={average} hasPrevious={hasPrevious} />
    </>
  );
}

/** Which color is which week, and the daily average. */
function Footer({
  average,
  hasPrevious,
}: {
  readonly average: string;
  readonly hasPrevious: boolean;
}): React.JSX.Element {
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
      <Legend hasPrevious={hasPrevious} />
      <Typography variant="label" noWrap>
        {average}
      </Typography>
    </Box>
  );
}

/** Which color is which week. */
function Legend({ hasPrevious }: { readonly hasPrevious: boolean }): React.JSX.Element {
  const { t } = useTranslation('time');
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', gap: 3 }}>
      {(hasPrevious ? (['this', 'last'] as const) : (['this'] as const)).map((which) => (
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
