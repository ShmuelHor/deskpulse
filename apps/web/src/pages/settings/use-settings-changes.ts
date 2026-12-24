import type { Settings } from '@deskpulse/shared/settings';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GatewayClient } from '../../api/gateway.js';
import { useTheme } from '../../theme/theme-provider.js';
import { isSaving, useSaveSettings } from './mutations.js';
import {
  applyChanges,
  hasChanges,
  NO_CHANGES,
  type SettingsChanges,
  withChange,
  withoutSaved,
} from './settings-changes.js';

export interface SettingsChangesState {
  /** The saved settings with the unconfirmed changes on them. */
  readonly shown: Settings;
  /** The last save failed and changes are still waiting. */
  readonly failed: boolean;
  readonly change: (next: SettingsChanges) => void;
  readonly retry: () => void;
  readonly discard: () => void;
}

function useApplyLook(): (look: Settings) => void {
  const { i18n } = useTranslation();
  const { setPreference, setPalette } = useTheme();
  return useCallback(
    ({ language, theme, palette }: Settings): void => {
      void i18n.changeLanguage(language);
      setPreference(theme);
      setPalette(palette);
    },
    [i18n, setPreference, setPalette],
  );
}

/**
 * Holds what the user changed until the gateway confirms it, and keeps the app looking the
 * way the page shows it. Once the page is closed, the app looks the way it was saved.
 */
export function useSettingsChanges(client: GatewayClient, saved: Settings): SettingsChangesState {
  const queryClient = useQueryClient();
  const applyLook = useApplyLook();
  // The ref is what a queued save reads when it runs; the state is what the page renders.
  const unconfirmed = useRef<SettingsChanges>(NO_CHANGES);
  const [pending, setPending] = useState<SettingsChanges>(NO_CHANGES);
  const open = useRef(true);

  const hold = useCallback((next: SettingsChanges): void => {
    unconfirmed.current = next;
    setPending(next);
  }, []);

  const applySavedLook = useCallback((): void => {
    const latest = queryClient.getQueryData<Settings>(['getSettings']);
    if (latest !== undefined) {
      applyLook(latest);
    }
  }, [queryClient, applyLook]);

  const { mutate, reset, isError } = useSaveSettings(client, {
    unconfirmed: () => unconfirmed.current,
    onSaved: (sent) => hold(withoutSaved(unconfirmed.current, sent)),
    onSettled: () => {
      // The finishing save still counts as running.
      if (!open.current && !isSaving(queryClient, 1)) {
        applySavedLook();
      }
    },
  });

  const shown = applyChanges(saved, pending);
  const { language, theme, palette } = shown;
  useEffect(() => {
    applyLook({ ...saved, language, theme, palette });
  }, [applyLook, saved, language, theme, palette]);

  useEffect(() => {
    open.current = true;
    return (): void => {
      open.current = false;
      // A save still on its way decides the look when it finishes.
      if (!isSaving(queryClient)) {
        applySavedLook();
      }
    };
  }, [queryClient, applySavedLook]);

  const change = useCallback(
    (next: SettingsChanges): void => {
      hold(withChange(unconfirmed.current, next));
      mutate();
    },
    [hold, mutate],
  );
  const discard = useCallback((): void => {
    hold(NO_CHANGES);
    reset();
  }, [hold, reset]);

  return {
    shown,
    failed: isError && hasChanges(pending),
    change,
    retry: (): void => mutate(),
    discard,
  };
}
