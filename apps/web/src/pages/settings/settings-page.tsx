import Alert from '@mui/material/Alert';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { Button } from '../../components/button.js';
import { knownAppsQuery } from '../focus/queries.js';
import { settingsQuery } from './queries.js';
import { SettingsView } from './settings-view.js';

interface SettingsPageProps {
  /** The router context's gateway client; tests inject a fake. */
  readonly client: GatewayClient;
}

const SKELETON_HEIGHT = 320;

/** Settings: appearance, pausing tracking, and the apps not to track or mute. */
export function SettingsPage({ client }: SettingsPageProps): React.JSX.Element {
  const { t } = useTranslation('settings');
  const settings = useQuery(settingsQuery(client));
  const known = useQuery(knownAppsQuery(client));

  return (
    <Stack spacing={4}>
      <Typography variant="pageTitle" component="h1">
        {t('title')}
      </Typography>
      {settings.data !== undefined ? (
        <SettingsView
          client={client}
          saved={settings.data}
          knownApps={{
            apps: known.data?.items,
            failed: known.isError,
            onRetry: (): void => void known.refetch(),
          }}
        />
      ) : settings.isError ? (
        <Alert
          severity="error"
          action={<Button onClick={(): void => void settings.refetch()}>{t('retry')}</Button>}
        >
          {t('error')}
        </Alert>
      ) : (
        <Skeleton aria-busy variant="rounded" height={SKELETON_HEIGHT} />
      )}
    </Stack>
  );
}
