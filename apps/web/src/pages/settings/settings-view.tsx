import { isBuiltInNeverMuted } from '@deskpulse/shared/never-muted';
import type { Settings } from '@deskpulse/shared/settings';
import { DEFAULT_ALERT_SENSITIVITY } from '@deskpulse/shared/settings';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useCallback, useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { Button } from '../../components/button.js';
import { Switch } from '../../components/switch.js';
import { Language } from '../../i18n/languages.js';
import { ThemePreference } from '../../theme/theme.js';
import { ChoiceField } from '../focus/choice-field.js';
import { AlertSensitivitySection } from './alert-sensitivity-section.js';
import { AppListSection, type KnownAppsRead } from './app-list-section.js';
import { PalettePicker } from './palette-picker.js';
import { SettingsSection } from './settings-section.js';
import { useSettingsChanges } from './use-settings-changes.js';

interface SettingsViewProps {
  readonly client: GatewayClient;
  /** The settings as the gateway last reported them. */
  readonly saved: Settings;
  readonly knownApps: KnownAppsRead;
}

/**
 * Every setting, saved as soon as it is changed. A change that could not be saved stays
 * on screen, with a way to try again or to drop it.
 */
export function SettingsView({ client, saved, knownApps }: SettingsViewProps): React.JSX.Element {
  const { t } = useTranslation('settings');
  const { shown, failed, change, retry, discard } = useSettingsChanges(client, saved);
  const switchId = useId();
  const hintId = useId();
  const toggleExcluded = useCallback(
    (appId: string, on: boolean): void => change({ excludedApps: { [appId]: on } }),
    [change],
  );
  const toggleSystem = useCallback(
    (appId: string, on: boolean): void => change({ systemApps: { [appId]: on } }),
    [change],
  );

  return (
    <Stack spacing={4}>
      {failed ? (
        <Box sx={{ position: 'sticky', insetBlockStart: 0, zIndex: 1 }}>
          <Alert
            severity="error"
            action={
              <Stack direction="row" spacing={2}>
                <Button onClick={retry}>{t('retry')}</Button>
                <Button onClick={discard}>{t('unsaved.discard')}</Button>
              </Stack>
            }
          >
            {t('unsaved.message')}
          </Alert>
        </Box>
      ) : null}

      <SettingsSection title={t('sections.appearance')}>
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 6 }}>
          <ChoiceField
            variant="segmented"
            label={t('language.label')}
            value={shown.language}
            choices={Language.options.map((value) => ({ value, label: t(`language.${value}`) }))}
            onChange={(value): void => change({ language: Language.parse(value) })}
          />
          <ChoiceField
            variant="segmented"
            label={t('theme.label')}
            value={shown.theme}
            choices={ThemePreference.options.map((value) => ({
              value,
              label: t(`theme.${value}`),
            }))}
            onChange={(value): void => change({ theme: ThemePreference.parse(value) })}
          />
        </Stack>
        <PalettePicker value={shown.palette} onChange={(palette): void => change({ palette })} />
      </SettingsSection>

      <SettingsSection title={t('sections.tracking')}>
        <Stack direction="row" spacing={3} sx={{ alignItems: 'center' }}>
          <Switch
            id={switchId}
            describedBy={hintId}
            label={t('tracking.pause')}
            checked={shown.trackingPaused}
            onChange={(trackingPaused): void => change({ trackingPaused })}
          />
          <Typography component="label" htmlFor={switchId}>
            {t('tracking.pause')}
          </Typography>
        </Stack>
        <Typography variant="small" id={hintId}>
          {t('tracking.hint')}
        </Typography>
      </SettingsSection>

      <AlertSensitivitySection
        levels={shown.alertSensitivity ?? DEFAULT_ALERT_SENSITIVITY}
        onChange={(alertSensitivity): void => change({ alertSensitivity })}
      />

      <AppListSection
        title={t('excludedApps.title')}
        hint={t('excludedApps.hint')}
        known={knownApps}
        selected={shown.privacy.excludedApps}
        onToggle={toggleExcluded}
      />
      <AppListSection
        title={t('systemApps.title')}
        hint={t('systemApps.hint')}
        known={knownApps}
        selected={shown.systemApps}
        hidden={isBuiltInNeverMuted}
        onToggle={toggleSystem}
      />
    </Stack>
  );
}
