import { isBuiltInNeverMuted } from '@deskpulse/shared/never-muted';
import type { Settings } from '@deskpulse/shared/settings';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { Button } from '../../components/button.js';
import { Switch } from '../../components/switch.js';
import { Language } from '../../i18n/languages.js';
import { ThemePreference } from '../../theme/theme.js';
import { useTheme } from '../../theme/theme-provider.js';
import { ChoiceField } from '../focus/choice-field.js';
import { AppListSection, type KnownAppsRead } from './app-list-section.js';
import { useSaveSettings } from './mutations.js';
import { PalettePicker } from './palette-picker.js';
import {
  applyChanges,
  hasChanges,
  NO_CHANGES,
  type SettingsChanges,
  withChange,
  withoutSaved,
} from './settings-changes.js';
import { SettingsSection } from './settings-section.js';

interface SettingsViewProps {
  readonly client: GatewayClient;
  /** The settings as the gateway last reported them. */
  readonly saved: Settings;
  readonly knownApps: KnownAppsRead;
}

/** Makes the app look the way the page shows it, including after a discarded change. */
function useAppearance({ language, theme, palette }: Settings): void {
  const { i18n } = useTranslation();
  const { setPreference, setPalette } = useTheme();
  useEffect(() => {
    void i18n.changeLanguage(language);
  }, [i18n, language]);
  useEffect(() => setPreference(theme), [setPreference, theme]);
  useEffect(() => setPalette(palette), [setPalette, palette]);
}

/**
 * Every setting, saved as soon as it is changed. A change that could not be saved stays
 * on screen, with a way to try again or to drop it.
 */
export function SettingsView({ client, saved, knownApps }: SettingsViewProps): React.JSX.Element {
  const { t } = useTranslation('settings');
  const [pending, setPending] = useState<SettingsChanges>(NO_CHANGES);
  const save = useSaveSettings(client, (sent) =>
    setPending((current) => withoutSaved(current, sent)),
  );
  const shown = applyChanges(saved, pending);
  useAppearance(shown);

  const change = (next: SettingsChanges): void => {
    const changes = withChange(pending, next);
    setPending(changes);
    save.mutate(changes);
  };
  const discard = (): void => {
    setPending(NO_CHANGES);
    save.reset();
  };

  return (
    <Stack spacing={4}>
      {save.isError && hasChanges(pending) ? (
        <Box sx={{ position: 'sticky', insetBlockStart: 0, zIndex: 1 }}>
          <Alert
            severity="error"
            action={
              <Stack direction="row" spacing={2}>
                <Button onClick={(): void => save.mutate(pending)}>{t('retry')}</Button>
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
            label={t('tracking.pause')}
            checked={shown.trackingPaused}
            onChange={(trackingPaused): void => change({ trackingPaused })}
          />
          <Typography>{t('tracking.pause')}</Typography>
        </Stack>
        <Typography variant="small">{t('tracking.hint')}</Typography>
      </SettingsSection>

      <AppListSection
        title={t('excludedApps.title')}
        hint={t('excludedApps.hint')}
        known={knownApps}
        saved={saved.privacy.excludedApps}
        selected={shown.privacy.excludedApps}
        onToggle={(appId, on): void => change({ excludedApps: { [appId]: on } })}
      />
      <AppListSection
        title={t('systemApps.title')}
        hint={t('systemApps.hint')}
        known={knownApps}
        saved={saved.systemApps}
        selected={shown.systemApps}
        hidden={(appId): boolean => isBuiltInNeverMuted(appId) && !shown.systemApps.includes(appId)}
        onToggle={(appId, on): void => change({ systemApps: { [appId]: on } })}
      />
    </Stack>
  );
}
