import type { BatteryNow } from '@deskpulse/shared/battery';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import type { SxProps, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { formatHoursMinutes, formatPercent } from './format.js';
import { NameText } from './name-text.js';
import type { Read } from './read.js';
import { ReadFailed } from './read-failed.js';
import { useFit } from './use-fit.js';
import { WidgetBody } from './widget-body.js';
import { WidgetList, WidgetRow } from './widget-row.js';

const RING_PX = 128;
const RING_THICKNESS = 3.5;
const FULL = 100;

export interface BatteryDetailData {
  readonly now: BatteryNow;
  /** The latest recorded charge cycles; undefined when none are recorded. */
  readonly cycles: Read<number | undefined>;
  /** The names of the apps that used the most power today, heaviest first. */
  readonly drains: Read<readonly string[]>;
}

/** How full the battery is, how worn it is and what is using it. */
export function BatteryDetailWidget(
  props: BatteryDetailData & { readonly compact: boolean },
): React.JSX.Element {
  const { now, cycles, drains, compact } = props;
  const { t, i18n } = useTranslation('performance');
  const { language } = i18n;
  const charge = formatPercent(now.capacityPct, language);
  const state =
    now.minutesRemaining === null
      ? t(`battery.status.${now.status}`)
      : t('battery.left', { time: formatHoursMinutes(now.minutesRemaining) });
  const shownValue = <T,>(read: Read<T>, show: (value: T) => ReactNode): ReactNode => {
    if (read.status === 'loading') {
      return t('battery.loading');
    }
    if (read.status === 'error') {
      return <ReadFailed onRetry={read.onRetry} />;
    }
    return show(read.value) ?? t('battery.unknown');
  };
  const rows: readonly { readonly key: string; readonly value: ReactNode }[] = [
    { key: 'charge', value: `${charge} · ${state}` },
    { key: 'health', value: formatPercent(now.healthPct, language) },
    ...(compact
      ? []
      : [
          {
            key: 'cycles',
            value: shownValue(cycles, (count) =>
              count === undefined ? undefined : new Intl.NumberFormat(language).format(count),
            ),
          },
        ]),
    {
      key: 'drains',
      value: shownValue(drains, (apps) =>
        apps.length === 0 ? undefined : apps.map((app) => <NameText key={app} name={app} />),
      ),
    },
  ];
  // The ring says the charge itself. Without room for it, the charge is a row, and rows go
  // from the end.
  const plans = [
    ...(compact ? [] : [{ ring: true, rows: rows.filter(({ key }) => key !== 'charge') }]),
    ...rows.map((_, dropped) => ({ ring: false, rows: rows.slice(0, rows.length - dropped) })),
  ];
  const { ref, level } = useFit(plans.length, props);
  const plan = plans[level] ?? { ring: false, rows: [] };

  return (
    <WidgetBody ref={ref}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flexGrow: 1 }}>
        {plan.ring && <Ring value={now.capacityPct} label={charge} note={state} />}
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <WidgetList>
            {plan.rows.map(({ key, value }) => (
              <WidgetRow key={key} compact={compact}>
                <Box component="span" sx={{ flexGrow: 1 }}>
                  {t(`battery.${key}`)}
                </Box>
                <Box component="span" sx={valueSx}>
                  {value}
                </Box>
              </WidgetRow>
            ))}
          </WidgetList>
        </Box>
      </Box>
    </WidgetBody>
  );
}

const valueSx = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  columnGap: 2,
  minWidth: 0,
  maxWidth: '100%',
  marginInlineStart: 'auto',
  color: 'text.secondary',
  '& > bdi:not(:last-child)::after': { content: '" ·"' },
} as const;

const trackSx: SxProps<Theme> = (theme) => ({
  position: 'absolute',
  color: theme.vars.palette.tokens.track,
});

interface RingProps {
  readonly value: number;
  readonly label: string;
  readonly note: string;
}

function Ring({ value, label, note }: RingProps): React.JSX.Element {
  return (
    <Box sx={{ position: 'relative', width: RING_PX, height: RING_PX, flexShrink: 0 }}>
      <CircularProgress
        aria-hidden
        variant="determinate"
        value={FULL}
        size={RING_PX}
        thickness={RING_THICKNESS}
        sx={trackSx}
      />
      <CircularProgress
        variant="determinate"
        value={value}
        size={RING_PX}
        thickness={RING_THICKNESS}
        aria-label={`${label} · ${note}`}
        sx={{ position: 'absolute' }}
      />
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          paddingInline: 3,
        }}
      >
        <Typography variant="number">{label}</Typography>
        <Typography variant="small" sx={{ color: 'text.secondary', lineHeight: 1.2 }}>
          {note}
        </Typography>
      </Box>
    </Box>
  );
}
