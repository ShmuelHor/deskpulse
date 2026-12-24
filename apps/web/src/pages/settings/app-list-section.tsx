import type { KnownApp } from '@deskpulse/shared/focus';
import Alert from '@mui/material/Alert';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../components/button.js';
import { appChoices } from './app-choices.js';
import { AppPicker } from './app-picker.js';
import { SettingsSection } from './settings-section.js';

const SKELETON_HEIGHT = 80;

/** The known apps as they were read: loading and failed never look like "no apps". */
export interface KnownAppsRead {
  readonly apps: readonly KnownApp[] | undefined;
  readonly failed: boolean;
  readonly onRetry: () => void;
}

interface AppListSectionProps {
  readonly title: string;
  readonly hint: string;
  readonly known: KnownAppsRead;
  readonly selected: readonly string[];
  /** Known apps left out of the choices, such as the ones that are never muted anyway. */
  readonly hidden?: (appId: string) => boolean;
  readonly onToggle: (appId: string, on: boolean) => void;
}

/** One list of apps in the settings, chosen from the apps found on this computer. */
export function AppListSection({
  title,
  hint,
  known,
  selected,
  hidden = (): boolean => false,
  onToggle,
}: AppListSectionProps): React.JSX.Element {
  const { t, i18n } = useTranslation('settings');
  // Every app that was on the list while the page is open stays a choice, so an app taken
  // off by mistake can be put back, and the focused row does not vanish.
  const [listed, setListed] = useState(selected);
  const added = selected.filter((appId) => !listed.includes(appId));
  if (added.length > 0) {
    setListed([...listed, ...added]);
  }
  const apps = appChoices(
    (known.apps ?? []).filter((app) => !hidden(app.appId) || listed.includes(app.appId)),
    listed,
    i18n.language,
  );
  return (
    <SettingsSection title={title}>
      <Typography variant="small">{hint}</Typography>
      {known.apps === undefined && known.failed ? (
        <Alert severity="warning" action={<Button onClick={known.onRetry}>{t('retry')}</Button>}>
          {t('apps.failed')}
        </Alert>
      ) : null}
      {known.apps === undefined && !known.failed ? (
        <Skeleton aria-busy variant="rounded" height={SKELETON_HEIGHT} />
      ) : null}
      {known.apps !== undefined && apps.length === 0 ? (
        <Typography variant="small">{t('apps.none')}</Typography>
      ) : null}
      <AppPicker label={title} apps={apps} selected={selected} onToggle={onToggle} />
    </SettingsSection>
  );
}
