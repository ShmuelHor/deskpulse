import type { Culprit } from '@deskpulse/shared/system';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { Tag } from '../../components/tag.js';
import type { WidgetSize } from '../../widgets/widget-registry.js';
import { type AppNames, isolate } from './app-names.js';
import type { DayRange } from './day-range.js';
import { DayStrip } from './day-strip.js';
import { formatClock, formatDuration } from './format.js';
import type { Read } from './read.js';
import { ReadFailed } from './read-failed.js';
import { mainCulprit, rankApps, type Slowdown, stuckMs } from './slowdowns.js';
import { rowsThatFit } from './tile-room.js';
import { WidgetBody } from './widget-body.js';
import { WidgetList, WidgetRow } from './widget-row.js';

/** Room the summary, the strip, the "earlier" line and the week line take, in px. */
const FULL_TAKEN_PX = 150;
const FULL_ROW_PX = 34;
const COMPACT_TAKEN_PX = 42;
const COMPACT_ROW_PX = 27;
const RANKED_SHOWN = 2;
const MIDDAY_HOURS = 12;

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
  readonly size: WidgetSize;
}

/** Did the computer struggle today, when, and which app was to blame. */
export function SlowdownsWidget({
  day,
  today,
  week,
  watchedSinceMs,
  names,
  compact,
  size,
}: SlowdownsWidgetProps): React.JSX.Element {
  const { t, i18n } = useTranslation('performance');
  const { language } = i18n;
  const nameOf = (culprit: Culprit): string => names.ofProcess(culprit);
  const clock = (ms: number): string => formatClock(ms, language);
  const muted = { color: 'text.secondary' } as const;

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

  const culprit = mainCulprit(rankApps(today, nameOf), today.length);
  const rows = compact
    ? rowsThatFit(size, COMPACT_TAKEN_PX, COMPACT_ROW_PX)
    : rowsThatFit(size, FULL_TAKEN_PX, FULL_ROW_PX);
  const shown = today.slice(-rows);
  const earlier = today.length - shown.length;
  const describe = (slowdown: Slowdown): string =>
    [
      clock(slowdown.startMs),
      t(`slowdowns.what.${slowdown.type}`),
      formatDuration(slowdown.endMs - slowdown.startMs, language),
      ...(slowdown.culprit === undefined ? [] : [isolate(nameOf(slowdown.culprit))]),
    ].join(' · ');

  return (
    <WidgetBody>
      <Typography variant={compact ? 'small' : 'body1'}>
        {today.some(({ ongoing }) => ongoing) && <strong>{`${t('slowdowns.now')} `}</strong>}
        {t('slowdowns.summary', {
          count: today.length,
          duration: formatDuration(stuckMs(today), language),
        })}{' '}
        {culprit === undefined
          ? t('slowdowns.noCulprit')
          : t('slowdowns.culprit', { app: isolate(culprit) })}
      </Typography>
      {!compact && (
        <DayStrip
          startMs={day.startMs}
          endMs={day.endMs}
          ticks={[
            clock(day.startMs),
            clock(new Date(day.startMs).setHours(MIDDAY_HOURS)),
            t('slowdowns.endOfDay'),
          ]}
          blocks={today.map((slowdown) => ({ ...slowdown, label: describe(slowdown) }))}
        />
      )}
      <WidgetList>
        {shown.map((slowdown) => (
          <WidgetRow key={slowdown.id} compact={compact}>
            <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {clock(slowdown.startMs)}
            </Box>
            <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography component="span" variant="inherit" noWrap sx={{ display: 'block' }}>
                {t(`slowdowns.what.${slowdown.type}`)}
              </Typography>
            </Box>
            <Tag variant="anomaly">
              {formatDuration(slowdown.endMs - slowdown.startMs, language)}
            </Tag>
            <Typography
              component="bdi"
              variant="inherit"
              noWrap
              title={slowdown.culprit === undefined ? undefined : nameOf(slowdown.culprit)}
              sx={{ ...muted, width: '32%', textAlign: 'end' }}
            >
              {slowdown.culprit === undefined ? '' : nameOf(slowdown.culprit)}
            </Typography>
          </WidgetRow>
        ))}
      </WidgetList>
      {!compact && earlier > 0 && (
        <Typography variant="small" sx={muted}>
          {t('slowdowns.earlier', { count: earlier })}
        </Typography>
      )}
      {!compact && <WeekLine week={week} nameOf={nameOf} />}
    </WidgetBody>
  );
}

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
  const ranked = rankApps(week.value, nameOf).slice(0, RANKED_SHOWN);
  if (ranked.length === 0) {
    return null;
  }
  const ranking = ranked.map(({ name, count }) => `${isolate(name)} (${count})`).join(' · ');
  return (
    <Typography variant="small" sx={{ color: 'text.secondary' }}>
      {t('slowdowns.week', { count: week.value.length, ranking })}
    </Typography>
  );
}
