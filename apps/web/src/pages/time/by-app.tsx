import type { WeekReport } from '@deskpulse/shared/reports';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { isOn } from '../../widgets/widget-registry.js';
import type { WidgetRenderProps } from '../../widgets/widget-types.js';
import { BarRows } from './bar-rows.js';
import { Columns } from './columns.js';
import { Figure } from './figure.js';
import { formatDuration, formatPercent } from './format.js';
import { Ring } from './ring.js';
import { COMPACT_ROW_PX, ROW_PX, rowsThatFit } from './rows-that-fit.js';
import { appByDay } from './week.js';
import { WeekLine } from './week-line.js';

/** Columns a one-cell-wide and a wider tile can label. */
const NARROW_COLUMNS = 3;
const WIDE_COLUMNS = 5;

interface ByAppProps extends WidgetRenderProps {
  readonly week: WeekReport;
  readonly todayIndex: number;
  /** Display names by app ID. An app without one is shown by its ID. Untrusted text. */
  readonly names: ReadonlyMap<string, string>;
}

/** Where the week's time went, app by app. */
export function ByApp({
  week,
  todayIndex,
  names,
  view,
  size,
  options,
}: ByAppProps): React.JSX.Element {
  const { t, i18n } = useTranslation('time');
  const language = i18n.language;
  const apps = week.topApps.filter((app) => app.seconds > 0);
  const [top] = apps;
  if (top === undefined) {
    return <Typography variant="small">{t('empty')}</Typography>;
  }
  const nameOf = (appId: string): string => names.get(appId) ?? appId;
  const duration = (seconds: number): string => formatDuration(seconds, language);
  const total = week.summary.totalSeconds;

  if (view === 'number') {
    return <Figure value={duration(top.seconds)} caption={nameOf(top.appId)} />;
  }
  if (view === 'ring') {
    const share = total > 0 ? top.seconds / total : 0;
    return (
      <Ring share={share} value={formatPercent(share, language)} caption={nameOf(top.appId)} />
    );
  }
  if (view === 'bars') {
    const shown = apps.slice(0, size.w > 1 ? WIDE_COLUMNS : NARROW_COLUMNS);
    return (
      <Columns
        columns={shown.map((app, index) => ({
          key: app.appId,
          label: nameOf(app.appId),
          value: duration(app.seconds),
          amount: app.seconds,
          current: index === 0,
          description: t('apps.total', { app: nameOf(app.appId), time: duration(app.seconds) }),
        }))}
      />
    );
  }
  if (view === 'line') {
    const caption = t('apps.perDay', { app: nameOf(top.appId) });
    return (
      <>
        <WeekLine
          language={language}
          narrow={size.w === 1}
          description={caption}
          dates={week.days.map((day) => day.date)}
          series={[
            {
              label: nameOf(top.appId),
              data: appByDay(week, top.appId).map((s, index) => (index > todayIndex ? null : s)),
              current: true,
            },
          ]}
        />
        <Typography variant="label" noWrap title={caption} sx={{ textAlign: 'center' }}>
          {caption}
        </Typography>
      </>
    );
  }
  const rowPx = isOn(options, 'compact') ? COMPACT_ROW_PX : ROW_PX;
  return (
    <BarRows
      rowPx={rowPx}
      rows={apps.slice(0, rowsThatFit(size.h, rowPx)).map((app, index) => ({
        key: app.appId,
        label: nameOf(app.appId),
        value: duration(app.seconds),
        share: app.seconds / top.seconds,
        current: index === 0,
      }))}
    />
  );
}
