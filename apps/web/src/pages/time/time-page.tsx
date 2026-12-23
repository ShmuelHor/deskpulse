import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { useWidgetGrid } from '../../widgets/use-widget-grid.js';
import { WidgetEditControls } from '../../widgets/widget-edit-controls.js';
import { WidgetGrid } from '../../widgets/widget-grid.js';
import { useTimeSources } from './time-sources.js';
import { useToday } from './use-today.js';

interface TimePageProps {
  /** The router context's gateway client; tests inject a fake. */
  readonly client: GatewayClient;
  /** Tests pin the day. Without it the page follows the clock. */
  readonly now?: Date;
}

/** Where the time went: this week by day and by app, and the unbroken stretches. */
export function TimePage({ client, now }: TimePageProps): React.JSX.Element {
  const { t } = useTranslation('time');
  const today = useToday();
  const sources = useTimeSources(client, now ?? today);
  const grid = useWidgetGrid({ page: 'time', client, sources });
  return (
    <Stack spacing={4}>
      <Box
        component="header"
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 3 }}
      >
        <Typography variant="pageTitle" component="h1">
          {t('title')}
        </Typography>
        <WidgetEditControls grid={grid} />
      </Box>
      <WidgetGrid grid={grid} />
    </Stack>
  );
}
