import { type AlertSensitivity, SensitivityLevel } from '@deskpulse/shared/settings';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { ChoiceField } from '../focus/choice-field.js';
import { SettingsSection } from './settings-section.js';

const RESOURCES = ['memory', 'cpu', 'io', 'temperature', 'disk'] as const;

interface AlertSensitivitySectionProps {
  readonly levels: AlertSensitivity;
  readonly onChange: (picked: Partial<AlertSensitivity>) => void;
}

/** One low, normal or high choice per resource: how early its alert is raised. */
export function AlertSensitivitySection({
  levels,
  onChange,
}: AlertSensitivitySectionProps): React.JSX.Element {
  const { t } = useTranslation('settings');
  const choices = SensitivityLevel.options.map((value) => ({
    value,
    label: t(`alerts.${value}`),
  }));
  return (
    <SettingsSection title={t('alerts.title')}>
      <Typography variant="small">{t('alerts.hint')}</Typography>
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 6 }}>
        {RESOURCES.map((resource) => (
          <ChoiceField
            key={resource}
            variant="segmented"
            label={t(`alerts.${resource}`)}
            value={levels[resource]}
            choices={choices}
            onChange={(value): void => onChange({ [resource]: SensitivityLevel.parse(value) })}
          />
        ))}
      </Stack>
      <Typography variant="small">{t('alerts.diskNote')}</Typography>
    </SettingsSection>
  );
}
