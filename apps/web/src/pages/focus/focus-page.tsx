import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { useWidgetGrid } from '../../widgets/use-widget-grid.js';
import { WidgetEditControls } from '../../widgets/widget-edit-controls.js';
import { WidgetGrid } from '../../widgets/widget-grid.js';
import { useFocusMutations } from './mutations.js';
import { ProfileDialogs, type ProfileTask } from './profile-dialogs.js';
import { useFocusWidgets } from './use-focus-widgets.js';

interface FocusPageProps {
  /** The router context's gateway client; tests inject a fake. */
  readonly client: GatewayClient;
}

/** Focus mode: start it, choose what it mutes, and see which alerts it held back. */
export function FocusPage({ client }: FocusPageProps): React.JSX.Element {
  const { t } = useTranslation('focus');
  const mutations = useFocusMutations(client);
  const [task, setTask] = useState<ProfileTask | undefined>(undefined);
  const { sources, profiles, knownApps } = useFocusWidgets(client, mutations, setTask);
  const grid = useWidgetGrid({ page: 'focus', client, sources });

  return (
    <>
      <Box
        component="header"
        sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}
      >
        <Typography variant="h1">{t('title')}</Typography>
        <WidgetEditControls grid={grid} />
      </Box>
      <WidgetGrid grid={grid} />
      <ProfileDialogs
        task={task}
        profiles={profiles}
        knownApps={knownApps}
        mutations={mutations}
        onChange={setTask}
      />
    </>
  );
}
