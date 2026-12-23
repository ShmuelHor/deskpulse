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

/** A length of time as minutes and seconds, "50:00". */
function clock(ms: number, language: string): string {
  const seconds = Math.round(ms / MS_PER_SECOND);
  const two = new Intl.NumberFormat(language, { minimumIntegerDigits: 2, useGrouping: false });
  return `${two.format(Math.floor(seconds / SECONDS_PER_MINUTE))}:${two.format(seconds % SECONDS_PER_MINUTE)}`;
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
  const number = new Intl.NumberFormat(i18n.language);
  const ran = session.endedAt - Date.parse(session.startedAt);
  const minutes = number.format(Math.max(1, Math.round(ran / MS_PER_MINUTE)));
  const muted = profile === undefined ? [] : mutedByProfile(profile, knownApps);

  return (
    <Dialog open onClose={onDone} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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
            <Typography variant="number">{clock(ran, i18n.language)}</Typography>
          </Box>
        </Box>
        <Box sx={{ minInlineSize: 0 }}>
          <Typography id={titleId} variant="number" component="h2">
            {t('summary.title', { minutes })}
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
