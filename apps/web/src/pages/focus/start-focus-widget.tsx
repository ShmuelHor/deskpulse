import type { FocusStart, FocusState, Profile } from '@deskpulse/shared/focus';
import { zodResolver } from '@hookform/resolvers/zod';
import Box from '@mui/material/Box';
import OutlinedInput from '@mui/material/OutlinedInput';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { TFunction } from 'i18next';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

import { Button } from '../../components/button.js';
import { isolated } from './app-names.js';
import { ChoiceField } from './choice-field.js';
import { DURATION_PRESETS, NEW_START_FORM, StartForm, type StartFormInput } from './start-form.js';
import { useMinutesLeft } from './use-minutes-left.js';

const UNTIL = 'until';
/** More profiles than this, or a longer name, do not fit a segmented control. */
const MAX_SEGMENTS = 3;
const MAX_SEGMENT_NAME = 20;
/** Space between the parts of the form, in theme spacing units. */
const FORM_GAP = 3;
const COMPACT_GAP = 2;
const rowSx = {
  display: 'flex',
  alignItems: 'center',
  gap: COMPACT_GAP,
  maxInlineSize: '100%',
  minInlineSize: 0,
} as const;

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
      sx={{ gap: COMPACT_GAP, minInlineSize: 0, alignItems: compact ? 'center' : 'flex-start' }}
    >
      <Typography variant="number" sx={{ flexShrink: 0 }}>
        {t('running', { minutes: new Intl.NumberFormat(i18n.language).format(minutes) })}
      </Typography>
      {name === undefined ? null : (
        // A very long name is cut short, so the stop button always keeps its place.
        <Typography noWrap title={name} sx={{ minInlineSize: 0, maxInlineSize: '100%' }}>
          {t('active.profile', { name: isolated(name) })}
        </Typography>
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
  const { ref: timeRef, ...timeInput } = register('until');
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
  const durationField = (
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
  );
  // Beside the other controls, never on a line of its own: the button must stay in sight.
  const timeField =
    mode === 'until' ? (
      <OutlinedInput
        {...timeInput}
        inputRef={timeRef}
        type="time"
        size="small"
        error={errors.until !== undefined}
        inputProps={{ 'aria-label': t('start.until') }}
        sx={{ flexShrink: 0 }}
      />
    ) : null;
  const profileField =
    chosen === undefined ? null : (
      <ChoiceField
        variant={segmented ? 'segmented' : 'select'}
        label={t('start.profile')}
        value={chosen.id}
        onChange={(value): void => setValue('profileId', value)}
        choices={profiles.map((profile) => ({ value: profile.id, label: profile.name }))}
      />
    );
  const submit = (
    <Button type="submit" variant="primary" disabled={busy}>
      {submitLabel(t, { mode, minutes: number.format(minutes), until })}
    </Button>
  );
  const error =
    errors.until === undefined ? null : (
      <Typography variant="small" role="alert" color="error">
        {t('form.invalidUntil')}
      </Typography>
    );

  return (
    <Stack
      component="form"
      noValidate
      onSubmit={(event: React.FormEvent): void =>
        void handleSubmit((body) =>
          onStart(chosen === undefined ? body : { ...body, profileId: chosen.id }),
        )(event)
      }
      sx={{ gap: compact ? COMPACT_GAP : FORM_GAP, minInlineSize: 0, alignItems: 'flex-start' }}
    >
      {compact ? (
        <>
          <Box sx={rowSx}>
            {durationField}
            {timeField}
            {profileField}
          </Box>
          <Box sx={rowSx}>
            {submit}
            {error}
          </Box>
        </>
      ) : (
        <>
          {durationField}
          {profileField}
          <Box sx={rowSx}>
            {timeField}
            {submit}
          </Box>
          {error}
        </>
      )}
    </Stack>
  );
}
