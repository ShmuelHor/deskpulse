import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { useWidgetGrid } from '../../widgets/use-widget-grid.js';
import { WidgetEditControls } from '../../widgets/widget-edit-controls.js';
import { WidgetGrid } from '../../widgets/widget-grid.js';
import { useNow } from './use-now.js';
import { usePerformanceSources } from './use-performance-sources.js';

interface PerformancePageProps {
  /** The router context's gateway client; tests inject a fake. */
  readonly client: GatewayClient;
  /** The moment "today" is read at. The route passes the current time; tests pin it. */
  readonly now?: Date;
}

/** Why the computer is slow: today's slowdowns, heat and memory, and the battery (SPEC §6.2). */
export function PerformancePage({ client, now }: PerformancePageProps): React.JSX.Element {
  const { t } = useTranslation('performance');
  const { sources, unavailable } = usePerformanceSources(client, useNow(now));
  const grid = useWidgetGrid({ page: 'performance', client, sources, unavailable });

  return (
    <Stack spacing={4}>
      <Box
        component="header"
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 3 }}
      >
        <Typography variant="pageTitle">{t('title')}</Typography>
        <WidgetEditControls grid={grid} />
      </Box>
      <WidgetGrid grid={grid} />
    </Stack>
  );
}
