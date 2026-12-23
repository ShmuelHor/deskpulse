import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { type AppNames, isolate } from './app-names.js';
import { formatGigabytes } from './format.js';
import type { HeatAndMemory } from './slowdowns.js';
import { WidgetBody } from './widget-body.js';
import { WidgetList, WidgetRow } from './widget-row.js';

export interface HeatMemoryData {
  readonly heat: HeatAndMemory;
  /** Whether there are readings today; without them "all normal" would be a guess. */
  readonly watched: boolean;
  readonly names: AppNames;
}

/** Overheating, a full memory and a suspected leak, today. */
export function HeatMemoryWidget({
  heat,
  watched,
  names,
  compact,
}: HeatMemoryData & { readonly compact: boolean }): React.JSX.Element {
  const { t, i18n } = useTranslation('performance');
  const { language } = i18n;
  const { overheated, hottest, memoryFilled, leak } = heat;
  const troubled = overheated > 0 || memoryFilled > 0 || leak !== undefined;

  if (!watched && !troubled) {
    return (
      <WidgetBody>
        <Typography variant={compact ? 'small' : 'body1'}>{t('noData')}</Typography>
      </WidgetBody>
    );
  }

  const degrees = new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'celsius',
    maximumFractionDigits: 0,
  });
  const leaking = (): string => {
    if (leak === undefined) {
      return t('heat.none');
    }
    const growth = t('heat.growth', {
      size: isolate(formatGigabytes(leak.bytesPerHour, language)),
    });
    return leak.culprit === undefined
      ? growth
      : `${isolate(names.ofProcess(leak.culprit))} · ${growth}`;
  };
  const rows = [
    {
      key: 'overheating',
      value:
        hottest === undefined
          ? t('heat.none')
          : t('heat.hot', { count: overheated, peak: degrees.format(hottest) }),
    },
    {
      key: 'filled',
      value: memoryFilled === 0 ? t('heat.none') : t('heat.times', { count: memoryFilled }),
    },
    { key: 'leak', value: leaking() },
  ];

  return (
    <WidgetBody>
      {!compact && (
        <Typography variant="body1">{troubled ? t('heat.look') : t('heat.normal')}</Typography>
      )}
      <WidgetList>
        {rows.map(({ key, value }) => (
          <WidgetRow key={key} compact={compact}>
            <Box component="span" sx={{ flexGrow: 1 }}>
              {t(`heat.${key}`)}
            </Box>
            <Typography
              component="span"
              variant="inherit"
              noWrap
              title={value}
              sx={{ color: 'text.secondary', maxWidth: '65%' }}
            >
              {value}
            </Typography>
          </WidgetRow>
        ))}
      </WidgetList>
    </WidgetBody>
  );
}
