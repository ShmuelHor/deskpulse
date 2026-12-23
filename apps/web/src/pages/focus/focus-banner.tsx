import type { Profile } from '@deskpulse/shared/focus';
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { StateBanner } from '../../app/state-banner.js';
import { appNames, isolated, mutedByProfile } from './app-names.js';
import { EXTRA_MINUTES, FocusSummaryDialog } from './focus-summary-dialog.js';
import { useFocusMutations } from './mutations.js';
import { focusStateQuery, knownAppsQuery, profilesQuery } from './queries.js';
import { useEndedSession } from './use-ended-session.js';
import { useMinutesLeft } from './use-minutes-left.js';

/**
 * Focus mode across every page (DESIGN §8): the bar while it runs, and the summary when it
 * ends. It asks only for the state until focus is on, and never polls.
 */
export function FocusBanner({
  client,
}: {
  readonly client: GatewayClient;
}): React.JSX.Element | null {
  const { t, i18n } = useTranslation('focus');
  const state = useQuery(focusStateQuery(client)).data;
  const active = state?.active === true ? state : undefined;
  const { ended, dismiss } = useEndedSession(client, state);
  // Read when a session first needs them. The end of a session must not read them again: it
  // may well be an outage, and they have not changed.
  const names = {
    enabled: active !== undefined || ended !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
  };
  const profiles = useQuery({ ...profilesQuery(client), ...names }).data?.items;
  const knownApps = useQuery({ ...knownAppsQuery(client), ...names }).data?.items ?? [];
  const mutations = useFocusMutations(client);
  const minutes = useMinutesLeft(active?.endsAt);
  const profileOf = (id: string | undefined): Profile | undefined =>
    profiles?.find((profile) => profile.id === id);

  const profile = profileOf(active?.profileId);
  const muted = profile === undefined ? [] : mutedByProfile(profile, knownApps);
  const text = [
    profile === undefined ? undefined : t('bannerProfile', { name: isolated(profile.name) }),
    muted.length === 0
      ? undefined
      : t('bannerMuted', { apps: appNames(muted, knownApps, i18n.language) }),
  ]
    .filter((part) => part !== undefined)
    .join(' ');

  return (
    <>
      {active === undefined || minutes === 0 ? null : (
        <StateBanner
          tone="focus"
          icon={<DarkModeOutlined fontSize="inherit" />}
          title={t('banner', { minutes: new Intl.NumberFormat(i18n.language).format(minutes) })}
          {...(text === '' ? {} : { text })}
          action={{
            label: t('stop'),
            busy: mutations.stopFocus.isPending,
            onClick: (): void => mutations.stopFocus.mutate(active.startedAt),
          }}
        />
      )}
      {ended === undefined ? null : (
        <FocusSummaryDialog
          session={ended}
          profile={profileOf(ended.profileId)}
          knownApps={knownApps}
          busy={mutations.startFocus.isPending}
          onDone={dismiss}
          onMore={(): void =>
            mutations.startFocus.mutate(
              { profileId: ended.profileId, minutes: EXTRA_MINUTES },
              { onSuccess: dismiss },
            )
          }
        />
      )}
    </>
  );
}
