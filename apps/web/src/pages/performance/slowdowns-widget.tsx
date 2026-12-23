import type { Culprit } from '@deskpulse/shared/system';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { Tag } from '../../components/tag.js';
import { type AppNames, isolate, shortened } from './app-names.js';
import type { DayRange } from './day-range.js';
import { DayStrip } from './day-strip.js';
import { formatClock, formatDuration } from './format.js';
import { NameText } from './name-text.js';
import type { Read } from './read.js';
import { ReadFailed } from './read-failed.js';
import { freezesIn, mainCulprit, rankApps, type Slowdown, stuckMs } from './slowdowns.js';
import { useFit } from './use-fit.js';
import { WidgetBody } from './widget-body.js';
import { WidgetList, WidgetRow } from './widget-row.js';

const RANKED_SHOWN = 2;
const MIDDAY_HOURS = 12;
/** More rows than the tallest tile holds. */
const MAX_ROWS = 20;
/** Rows kept before the week line is given up for them. */
const ROWS_BEFORE_WEEK = 2;

interface Plan {
  readonly rows: number;
  readonly strip: boolean;
  readonly week: boolean;
}

/** From the fullest content to the least: rows go first, then the week line, then the strip. */
function plansFor(total: number, compact: boolean): Plan[] {
  const most = Math.min(total, MAX_ROWS);
  const down = (from: number, to: number): number[] =>
    Array.from({ length: Math.max(0, from - to + 1) }, (_, index) => from - index);
  if (compact) {
    return down(most, 0).map((rows) => ({ rows, strip: false, week: false }));
  }
  const kept = Math.min(most, ROWS_BEFORE_WEEK);
  return [
    ...down(most, kept).map((rows) => ({ rows, strip: true, week: true })),
    ...down(kept, 1).map((rows) => ({ rows, strip: true, week: false })),
    { rows: Math.min(most, 1), strip: false, week: false },
    { rows: 0, strip: false, week: false },
  ];
}

export interface SlowdownsData {
  readonly day: DayRange;
  readonly today: readonly Slowdown[];
  /** The last seven days, today included. */
  readonly week: Read<readonly Slowdown[]>;
  /** When today's readings began; undefined when there are none. */
  readonly watchedSinceMs: number | undefined;
  readonly names: AppNames;
}

interface SlowdownsWidgetProps extends SlowdownsData {
  readonly compact: boolean;
}

/** Did the computer struggle today, when, and which app was to blame. */
export function SlowdownsWidget(props: SlowdownsWidgetProps): React.JSX.Element {
  const { day, today, week, watchedSinceMs, names, compact } = props;
  const { t, i18n } = useTranslation('performance');
  const { language } = i18n;
  const nameOf = (culprit: Culprit): string => names.ofProcess(culprit);
  const clock = (ms: number): string => formatClock(ms, language);
  const muted = { color: 'text.secondary' } as const;
  const plans = plansFor(today.length, compact);
  const { ref, level } = useFit(plans.length, props);
  const plan = plans[level] ?? { rows: 0, strip: false, week: false };

  if (today.length === 0) {
    return (
      <WidgetBody>
        <Typography variant={compact ? 'small' : 'body1'}>
          {watchedSinceMs === undefined ? t('noData') : t('slowdowns.calm')}
        </Typography>
        {watchedSinceMs !== undefined && (
          <Typography variant="small" sx={muted}>
            {t('slowdowns.since', { time: clock(watchedSinceMs) })}
          </Typography>
        )}
        {!compact && <WeekLine week={week} nameOf={nameOf} />}
      </WidgetBody>
    );
  }

  const freezes = freezesIn(today, nameOf);
  const culprit = mainCulprit(rankApps(freezes), freezes.length);
  const shown = today.slice(today.length - plan.rows);
  const earlier = today.length - shown.length;
  const noonMs = new Date(day.startMs).setHours(MIDDAY_HOURS);
  const describe = (slowdown: Slowdown): string =>
    [
      clock(slowdown.startMs),
      t(`slowdowns.what.${slowdown.type}`),
      formatDuration(slowdown.endMs - slowdown.startMs, language),
      ...(slowdown.culprit === undefined ? [] : [isolate(nameOf(slowdown.culprit))]),
    ].join(' · ');

  return (
    <WidgetBody ref={ref}>
      <Typography variant={compact ? 'small' : 'body1'} title={culprit}>
        {today.some(({ ongoing }) => ongoing) && <strong>{`${t('slowdowns.now')} `}</strong>}
        {t('slowdowns.summary', {
          count: freezes.length,
          duration: formatDuration(stuckMs(freezes), language),
        })}{' '}
        {culprit === undefined
          ? t('slowdowns.noCulprit')
          : t('slowdowns.culprit', { app: isolate(shortened(culprit)) })}
      </Typography>
      {plan.strip && (
        <DayStrip
          startMs={day.startMs}
          endMs={day.endMs}
          ticks={{
            start: clock(day.startMs),
            noon: { label: clock(noonMs), atMs: noonMs },
            end: t('slowdowns.endOfDay'),
          }}
          blocks={today.map((slowdown) => ({ ...slowdown, label: describe(slowdown) }))}
        />
      )}
      <WidgetList>
        {shown.map((slowdown) => (
          <WidgetRow key={slowdown.id} compact={compact}>
            <Box component="span" sx={clockSx}>
              {clock(slowdown.startMs)}
            </Box>
            <Box component="span" sx={{ flexGrow: 1 }}>
              {t(`slowdowns.what.${slowdown.type}`)}
            </Box>
            <Tag variant="anomaly">
              {formatDuration(slowdown.endMs - slowdown.startMs, language)}
            </Tag>
            {slowdown.culprit !== undefined && (
              <Box component="span" sx={culpritSx}>
                <NameText name={nameOf(slowdown.culprit)} />
              </Box>
            )}
          </WidgetRow>
        ))}
      </WidgetList>
      {!compact && earlier > 0 && (
        <Typography variant="small" sx={muted}>
          {t('slowdowns.earlier', { count: earlier })}
        </Typography>
      )}
      {plan.week && <WeekLine week={week} nameOf={nameOf} />}
    </WidgetBody>
  );
}

const clockSx = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;
const culpritSx = {
  minWidth: 0,
  maxWidth: '100%',
  marginInlineStart: 'auto',
  color: 'text.secondary',
} as const;

/** The repeat offenders of the last seven days, as one sentence. */
function WeekLine({
  week,
  nameOf,
}: {
  readonly week: Read<readonly Slowdown[]>;
  readonly nameOf: (culprit: Culprit) => string;
}): React.JSX.Element | null {
  const { t } = useTranslation('performance');
  if (week.status === 'loading') {
    return null;
  }
  if (week.status === 'error') {
    return (
      <Typography variant="small">
        {t('slowdowns.weekFailed')} <ReadFailed onRetry={week.onRetry} />
      </Typography>
    );
  }
  const freezes = freezesIn(week.value, nameOf);
  const ranked = rankApps(freezes).slice(0, RANKED_SHOWN);
  if (ranked.length === 0) {
    return null;
  }
  const ranking = ranked
    .map(({ name, count }) => `${isolate(shortened(name))} (${count})`)
    .join(' · ');
  return (
    <Typography variant="small" sx={{ color: 'text.secondary' }}>
      {t('slowdowns.week', { count: freezes.length, ranking })}
    </Typography>
  );
}
