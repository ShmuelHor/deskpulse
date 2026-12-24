import type { Settings } from '@deskpulse/shared/settings';
import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';

import type { GatewayClient } from '../../api/gateway.js';
import { applyChanges, hasChanges, type SettingsChanges } from './settings-changes.js';

const SAVE_KEY = ['updateSettings'];

export interface SaveCallbacks {
  /** The changes still unconfirmed, asked for when a save runs rather than when it is queued. */
  readonly unconfirmed: () => SettingsChanges;
  readonly onSaved: (sent: SettingsChanges) => void;
  /** After every save, saved or not. It runs even when the page is already closed. */
  readonly onSettled: () => void;
}

interface Saved {
  readonly settings: Settings;
  readonly sent: SettingsChanges;
}

/**
 * Saves the unconfirmed changes on top of a fresh read, one save at a time, and announces
 * it with a toast (`meta.successMessage`). A save with nothing left to write only reads.
 */
export function useSaveSettings(
  client: GatewayClient,
  { unconfirmed, onSaved, onSettled }: SaveCallbacks,
): UseMutationResult<Saved, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: SAVE_KEY,
    // Two saves side by side would each read before the other wrote.
    scope: { id: 'settings' },
    // The gateway is on this computer, so a save must not wait for a network.
    networkMode: 'always',
    mutationFn: async (): Promise<Saved> => {
      const fresh = await client.request('getSettings');
      const sent = unconfirmed();
      if (!hasChanges(sent)) {
        return { settings: fresh, sent };
      }
      const body = applyChanges(fresh, sent);
      return { settings: await client.request('updateSettings', { body }), sent };
    },
    meta: { successMessage: 'settings:toast.saved' },
    onSuccess: async ({ settings, sent }): Promise<void> => {
      // A read still in flight may hold the value from before this save.
      await queryClient.cancelQueries({ queryKey: ['getSettings'] });
      queryClient.setQueryData(['getSettings'], settings);
      onSaved(sent);
    },
    onSettled,
  });
}

/** Whether a save is queued or running, other than `ignored` ones that are just finishing. */
export function isSaving(queryClient: ReturnType<typeof useQueryClient>, ignored = 0): boolean {
  return queryClient.isMutating({ mutationKey: SAVE_KEY }) > ignored;
}
