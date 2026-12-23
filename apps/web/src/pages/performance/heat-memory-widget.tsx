import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { type AppNames, isolate } from './app-names.js';
import { formatGigabytes } from './format.js';
import { NameText } from './name-text.js';
import type { HeatAndMemory } from './slowdowns.js';
import { useFit } from './use-fit.js';
import { WidgetBody } from './widget-body.js';
import { WidgetList, WidgetRow } from './widget-row.js';

export interface HeatMemoryData {
  readonly heat: HeatAndMemory;
  /** Whether there are readings today; without them "all normal" would be a guess. */
  readonly watched: boolean;
  readonly names: AppNames;
}

const ROWS = 3;

const valueSx = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  columnGap: 2,
  minWidth: 0,
  maxWidth: '100%',
  marginInlineStart: 'auto',
  color: 'text.secondary',
} as const;

/** Overheating, a full memory and a suspected leak, today. */
export function HeatMemoryWidget(
  props: HeatMemoryData & { readonly compact: boolean },
): React.JSX.Element {
  const { heat, watched, names, compact } = props;
  const { ref, level } = useFit(ROWS, props);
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
  const leaking = (): ReactNode => {
    if (leak === undefined) {
      return t('heat.none');
    }
    const growth = t('heat.growth', {
      size: isolate(formatGigabytes(leak.bytesPerHour, language)),
    });
    return (
      <>
        {leak.culprit !== undefined && <NameText name={names.ofProcess(leak.culprit)} />}
        <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
          {growth}
        </Box>
      </>
    );
  };
  const rows = [
    {
      key: 'overheating',
      troubled: overheated > 0,
      value:
        hottest === undefined
          ? t('heat.none')
          : t('heat.hot', { count: overheated, peak: degrees.format(hottest) }),
    },
    {
      key: 'filled',
      troubled: memoryFilled > 0,
      value: memoryFilled === 0 ? t('heat.none') : t('heat.times', { count: memoryFilled }),
    },
    { key: 'leak', troubled: leak !== undefined, value: leaking() },
  ];
  // Should a row not fit, the ones with nothing to report go first.
  const shown = [...rows]
    .sort((a, b) => Number(b.troubled) - Number(a.troubled))
    .slice(0, ROWS - level);

  return (
    <WidgetBody ref={ref}>
      {!compact && (
        <Typography variant="body1">{troubled ? t('heat.look') : t('heat.normal')}</Typography>
      )}
      <WidgetList>
        {shown.map(({ key, value }) => (
          <WidgetRow key={key} compact={compact}>
            <Box component="span" sx={{ flexGrow: 1 }}>
              {t(`heat.${key}`)}
            </Box>
            <Box component="span" sx={valueSx}>
              {value}
            </Box>
          </WidgetRow>
        ))}
      </WidgetList>
    </WidgetBody>
  );
}
