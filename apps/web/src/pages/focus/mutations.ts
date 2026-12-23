import type { FocusChange, FocusStart, Profile, ProfileInput } from '@deskpulse/shared/focus';
import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';

import type { GatewayClient } from '../../api/gateway.js';
import { focusStateQuery, sessionAlertsQuery } from './queries.js';
import { noteSessionEnd } from './session-end.js';

/** Starting or stopping focus changes the state and what is queued. */
const FOCUS_QUERIES = ['focusState', 'focusQueue'] as const;

interface ProfileUpdate {
  readonly id: string;
  readonly body: ProfileInput;
}

export interface FocusMutations {
  readonly startFocus: UseMutationResult<FocusChange, Error, FocusStart>;
  /** Takes the running session's start time. */
  readonly stopFocus: UseMutationResult<FocusChange, Error, string>;
  readonly createProfile: UseMutationResult<Profile, Error, ProfileInput>;
  readonly updateProfile: UseMutationResult<Profile, Error, ProfileUpdate>;
  readonly deleteProfile: UseMutationResult<undefined, Error, string>;
}

/** Every write of the Focus page. Each one announces its success with a toast (`meta.successMessage`). */
export function useFocusMutations(client: GatewayClient): FocusMutations {
  const queryClient = useQueryClient();
  const refresh = (keys: readonly string[]) => async (): Promise<void> => {
    await Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  };

  const startFocus = useMutation({
    mutationFn: (body: FocusStart) => client.request('focusStart', { body }),
    meta: { successMessage: 'focus:toast.started' },
    onSuccess: refresh(FOCUS_QUERIES),
  });
  const stopFocus = useMutation({
    mutationFn: async (startedAt: string) => {
      // Stopping empties the queue, so the summary reads it first. A failed read does not
      // block the stop.
      await queryClient.prefetchQuery({ ...sessionAlertsQuery(client, startedAt), staleTime: 0 });
      // Only a session that is still running ends now; it may have been stopped elsewhere.
      const before = await queryClient
        .fetchQuery({ ...focusStateQuery(client), staleTime: 0 })
        .catch(() => undefined);
      const change = await client.request('focusStop');
      if (before?.active === true && before.startedAt === startedAt) {
        noteSessionEnd(queryClient, startedAt, Date.now());
      }
      return change;
    },
    meta: { successMessage: 'focus:toast.stopped' },
    onSuccess: refresh(FOCUS_QUERIES),
  });
  const createProfile = useMutation({
    mutationFn: (body: ProfileInput) => client.request('createProfile', { body }),
    meta: { successMessage: 'focus:toast.profileCreated' },
    onSuccess: refresh(['listProfiles']),
  });
  const updateProfile = useMutation({
    mutationFn: ({ id, body }: ProfileUpdate) =>
      client.request('updateProfile', { params: { id }, body }),
    meta: { successMessage: 'focus:toast.profileSaved' },
    onSuccess: refresh(['listProfiles']),
  });
  const deleteProfile = useMutation({
    mutationFn: (id: string) => client.request('deleteProfile', { params: { id } }),
    meta: { successMessage: 'focus:toast.profileDeleted' },
    onSuccess: refresh(['listProfiles', 'focusState']),
  });
  return {
    startFocus,
    stopFocus,
    createProfile,
    updateProfile,
    deleteProfile,
  };
}
