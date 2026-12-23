import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { isOn } from '../../widgets/widget-registry.js';
import type { WidgetSource, WidgetSources } from '../../widgets/widget-types.js';
import { HeldAlertList } from './held-alert-list.js';
import type { FocusMutations } from './mutations.js';
import type { ProfileTask } from './profile-dialogs.js';
import { ProfilesWidget } from './profiles-widget.js';
import { alertQueueQuery, focusStateQuery, knownAppsQuery, profilesQuery } from './queries.js';
import { StartFocusWidget } from './start-focus-widget.js';

export interface FocusWidgets {
  readonly sources: WidgetSources;
  readonly profiles: readonly Profile[];
  readonly knownApps: readonly KnownApp[];
}

/** A widget that draws once every query it reads has data; a failed one offers a retry. */
function sourceOf(
  queries: readonly UseQueryResult<unknown, Error>[],
  render: Extract<WidgetSource, { status: 'ready' }>['render'] | undefined,
): WidgetSource {
  const failed = queries.filter((query) => query.isError && query.data === undefined);
  if (failed.length > 0) {
    return {
      status: 'error',
      onRetry: (): void => void Promise.all(failed.map((query) => query.refetch())),
    };
  }
  return render === undefined ? { status: 'loading' } : { status: 'ready', render };
}

/**
 * The bodies of the Focus page's widgets. `last-focus` has none: the API does not report past
 * sessions yet, so the grid leaves it out.
 */
export function useFocusWidgets(
  client: GatewayClient,
  mutations: FocusMutations,
  onProfileTask: (task: ProfileTask) => void,
): FocusWidgets {
  const { t } = useTranslation('focus');
  const state = useQuery(focusStateQuery(client));
  const profiles = useQuery(profilesQuery(client));
  const knownApps = useQuery(knownAppsQuery(client));
  const queue = useQuery(alertQueueQuery(client));

  const focus = state.data;
  const profileItems = profiles.data?.items;
  const knownItems = knownApps.data?.items;
  const held = queue.data?.items;

  const sources: WidgetSources = {
    'start-focus': sourceOf(
      [state, profiles],
      focus === undefined || profileItems === undefined
        ? undefined
        : ({ options }): React.JSX.Element => (
            <StartFocusWidget
              state={focus}
              profiles={profileItems}
              compact={isOn(options, 'compact')}
              busy={mutations.startFocus.isPending || mutations.stopFocus.isPending}
              onStart={(body): void => mutations.startFocus.mutate(body)}
              onStop={(startedAt): void => mutations.stopFocus.mutate(startedAt)}
            />
          ),
    ),
    profiles: sourceOf(
      [profiles, knownApps],
      profileItems === undefined || knownItems === undefined
        ? undefined
        : ({ options }): React.JSX.Element => (
            <ProfilesWidget
              profiles={profileItems}
              knownApps={knownItems}
              compact={isOn(options, 'compact')}
              onAdd={(): void => onProfileTask({ kind: 'edit', profile: undefined })}
              onEdit={(profile): void => onProfileTask({ kind: 'edit', profile })}
            />
          ),
    ),
    'held-alerts': sourceOf(
      [queue],
      held === undefined
        ? undefined
        : ({ options }): React.JSX.Element => (
            <Box sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
              {held.length === 0 ? (
                <Typography color="text.secondary">{t('queue.empty')}</Typography>
              ) : (
                <HeldAlertList items={held} compact={isOn(options, 'compact')} />
              )}
            </Box>
          ),
    ),
  };
  return { sources, profiles: profileItems ?? [], knownApps: knownItems ?? [] };
}
