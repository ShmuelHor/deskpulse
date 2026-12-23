import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../components/button.js';
import { appNames, mutedByProfile } from './app-names.js';
import { HeldAlertList } from './held-alert-list.js';
import { MS_PER_MINUTE } from './time-left.js';
import type { EndedSession } from './use-ended-session.js';

/** The length of the extra session the dialog offers. */
export const EXTRA_MINUTES = 25;

const RING_PX = 80;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1_000;

const MINUTES_PER_HOUR = 60;
/** From here on minutes and seconds no longer fit the ring. */
const LONG_MINUTES = 100;

/** A length of time as "50:00", or as hours and minutes ("2:05") when it is long. */
function clock(ms: number, language: string): string {
  const total = Math.round(ms / MS_PER_SECOND);
  const two = new Intl.NumberFormat(language, { minimumIntegerDigits: 2, useGrouping: false });
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  if (minutes >= LONG_MINUTES) {
    const hours = Math.floor(minutes / MINUTES_PER_HOUR);
    return `${hours}:${two.format(minutes % MINUTES_PER_HOUR)}`;
  }
  return `${two.format(minutes)}:${two.format(total % SECONDS_PER_MINUTE)}`;
}

/** The ring with the time in it. */
function Ring({ time }: { readonly time: string }): React.JSX.Element {
  return (
    <Box aria-hidden sx={{ position: 'relative', flexShrink: 0, lineHeight: 0 }}>
      <CircularProgress variant="determinate" value={100} size={RING_PX} />
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography variant="number">{time}</Typography>
      </Box>
    </Box>
  );
}

interface FocusSummaryDialogProps {
  readonly session: EndedSession;
  readonly profile: Profile | undefined;
  readonly knownApps: readonly KnownApp[];
  readonly busy: boolean;
  readonly onMore: () => void;
  readonly onDone: () => void;
}

/** What a focus session that just ended did: how long it ran and what waited. */
export function FocusSummaryDialog({
  session,
  profile,
  knownApps,
  busy,
  onMore,
  onDone,
}: FocusSummaryDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation('focus');
  const titleId = useId();
  const headerId = useId();
  const number = new Intl.NumberFormat(i18n.language);
  const ran =
    session.endedAt === undefined ? undefined : session.endedAt - Date.parse(session.startedAt);
  const title =
    ran === undefined
      ? t('summary.titleUnknown')
      : t('summary.title', {
          minutes: number.format(Math.max(1, Math.round(ran / MS_PER_MINUTE))),
        });
  const muted = profile === undefined ? [] : mutedByProfile(profile, knownApps);

  return (
    <Dialog open onClose={onDone} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle
        id={headerId}
        component="div"
        sx={{ display: 'flex', alignItems: 'center', gap: 4 }}
      >
        {ran === undefined ? null : <Ring time={clock(ran, i18n.language)} />}
        <Box sx={{ minInlineSize: 0 }}>
          <Typography id={titleId} variant="number" component="h2">
            {title}
          </Typography>
          {muted.length === 0 ? null : (
            <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {t('summary.restored', { apps: appNames(muted, knownApps, i18n.language) })}
            </Typography>
          )}
        </Box>
      </DialogTitle>
      {session.alerts.length === 0 ? null : (
        <DialogContent>
          <Typography variant="label">{t('summary.waited')}</Typography>
          <HeldAlertList items={session.alerts} compact />
        </DialogContent>
      )}
      <DialogActions>
        <Button disabled={busy} onClick={onMore}>
          {t('summary.more', { minutes: number.format(EXTRA_MINUTES) })}
        </Button>
        <Button variant="primary" onClick={onDone}>
          {t('summary.done')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
