import type { Settings } from '@deskpulse/shared/settings';
import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';

import type { GatewayClient } from '../../api/gateway.js';
import { applyChanges, type SettingsChanges } from './settings-changes.js';

/**
 * Saves the user's changes on top of a fresh read, one save at a time, and announces it
 * with a toast (`meta.successMessage`).
 */
export function useSaveSettings(
  client: GatewayClient,
  onSaved: (sent: SettingsChanges) => void,
): UseMutationResult<Settings, Error, SettingsChanges> {
  const queryClient = useQueryClient();
  return useMutation({
    // Two saves side by side would each read before the other wrote.
    scope: { id: 'settings' },
    // The gateway is on this computer, so a save must not wait for a network.
    networkMode: 'always',
    mutationFn: async (changes: SettingsChanges) => {
      const fresh = await client.request('getSettings');
      return client.request('updateSettings', { body: applyChanges(fresh, changes) });
    },
    meta: { successMessage: 'settings:toast.saved' },
    onSuccess: async (saved, sent): Promise<void> => {
      // A read still in flight may hold the value from before this save.
      await queryClient.cancelQueries({ queryKey: ['getSettings'] });
      queryClient.setQueryData(['getSettings'], saved);
      onSaved(sent);
    },
  });
}
