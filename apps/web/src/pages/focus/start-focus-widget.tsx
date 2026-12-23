import type { FocusStart, FocusState, Profile } from '@deskpulse/shared/focus';
import { zodResolver } from '@hookform/resolvers/zod';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { TFunction } from 'i18next';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

import { Button } from '../../components/button.js';
import { ChoiceField } from './choice-field.js';
import { TextField } from './form-controls.js';
import { DURATION_PRESETS, NEW_START_FORM, StartForm, type StartFormInput } from './start-form.js';
import { useMinutesLeft } from './use-minutes-left.js';

const UNTIL = 'until';
/** More profiles than this, or a longer name, do not fit a segmented control. */
const MAX_SEGMENTS = 3;
const MAX_SEGMENT_NAME = 20;
/** Space between the parts of the form, in theme spacing units. */
const FORM_GAP = 3;
const COMPACT_GAP = 2;

interface StartFocusWidgetProps {
  readonly state: FocusState;
  readonly profiles: readonly Profile[];
  readonly compact: boolean;
  readonly busy: boolean;
  readonly onStart: (body: FocusStart) => void;
  readonly onStop: (startedAt: string) => void;
}

/** The start button says what it will do. */
function submitLabel(
  t: TFunction<'focus'>,
  { mode, minutes, until }: { mode: StartFormInput['mode']; minutes: string; until: string },
): string {
  if (mode === 'minutes') {
    return t('start.submitMinutes', { minutes });
  }
  return until === '' ? t('start.submit') : t('start.submitUntil', { until });
}

/** The form that starts focus, or what is running, with a stop button. */
export function StartFocusWidget(props: StartFocusWidgetProps): React.JSX.Element {
  const { state } = props;
  return state.active ? <Running {...props} state={state} /> : <Start {...props} />;
}

function Running({
  state,
  profiles,
  compact,
  busy,
  onStop,
}: StartFocusWidgetProps & {
  readonly state: Extract<FocusState, { active: true }>;
}): React.JSX.Element {
  const { t, i18n } = useTranslation('focus');
  const minutes = useMinutesLeft(state.endsAt);
  const name = profiles.find((profile) => profile.id === state.profileId)?.name;
  return (
    <Stack
      direction={compact ? 'row' : 'column'}
      sx={{
        gap: COMPACT_GAP,
        alignItems: compact ? 'center' : 'flex-start',
        flexWrap: compact ? 'wrap' : 'nowrap',
        overflow: 'auto',
      }}
    >
      <Typography variant="number">
        {t('running', { minutes: new Intl.NumberFormat(i18n.language).format(minutes) })}
      </Typography>
      {name === undefined ? null : (
        <Typography sx={{ overflowWrap: 'anywhere' }}>{t('active.profile', { name })}</Typography>
      )}
      <Button disabled={busy} onClick={(): void => onStop(state.startedAt)}>
        {t('stop')}
      </Button>
    </Stack>
  );
}

function Start({ profiles, compact, busy, onStart }: StartFocusWidgetProps): React.JSX.Element {
  const { t, i18n } = useTranslation('focus');
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<StartFormInput, unknown, z.output<typeof StartForm>>({
    resolver: zodResolver(StartForm),
    defaultValues: NEW_START_FORM,
  });
  const [mode, minutes, until, profileId] = useWatch({
    control,
    name: ['mode', 'minutes', 'until', 'profileId'],
  });
  const number = new Intl.NumberFormat(i18n.language);
  // The profile shown as chosen is the one that is sent, so the two never differ.
  const chosen = profiles.find((profile) => profile.id === profileId) ?? profiles[0];
  const segmented =
    !compact &&
    profiles.length <= MAX_SEGMENTS &&
    profiles.every((profile) => profile.name.length <= MAX_SEGMENT_NAME);

  const pickDuration = (value: string): void => {
    setValue('mode', value === UNTIL ? 'until' : 'minutes');
    if (value !== UNTIL) {
      setValue('minutes', Number(value));
    }
  };
  return (
    <Stack
      component="form"
      noValidate
      onSubmit={(event: React.FormEvent): void =>
        void handleSubmit((body) =>
          onStart(chosen === undefined ? body : { ...body, profileId: chosen.id }),
        )(event)
      }
      direction={compact ? 'row' : 'column'}
      spacing={compact ? 0 : FORM_GAP}
      sx={{
        flexGrow: 1,
        minHeight: 0,
        overflow: 'auto',
        alignItems: compact ? 'center' : 'flex-start',
        alignContent: 'flex-start',
        ...(compact && { flexWrap: 'wrap', gap: COMPACT_GAP }),
      }}
    >
      <ChoiceField
        variant={compact ? 'select' : 'segmented'}
        label={t('start.duration')}
        value={mode === 'until' ? UNTIL : String(minutes)}
        onChange={pickDuration}
        choices={[
          ...DURATION_PRESETS.map((preset) => ({
            value: String(preset),
            label: t('start.preset', { minutes: number.format(preset) }),
          })),
          { value: UNTIL, label: t('start.untilChoice') },
        ]}
      />
      {mode === 'until' ? (
        <TextField
          label={t('start.until')}
          type="time"
          register={register('until')}
          error={errors.until === undefined ? undefined : t('form.invalidUntil')}
        />
      ) : null}
      {chosen === undefined ? null : (
        <ChoiceField
          variant={segmented ? 'segmented' : 'select'}
          label={t('start.profile')}
          value={chosen.id}
          onChange={(value): void => setValue('profileId', value)}
          choices={profiles.map((profile) => ({ value: profile.id, label: profile.name }))}
        />
      )}
      <Button type="submit" variant="primary" disabled={busy}>
        {submitLabel(t, { mode, minutes: number.format(minutes), until })}
      </Button>
    </Stack>
  );
}
