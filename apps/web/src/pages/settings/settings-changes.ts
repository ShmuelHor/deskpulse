import {
  type AlertSensitivity,
  DEFAULT_ALERT_SENSITIVITY,
  type Settings,
} from '@deskpulse/shared/settings';

/** Which apps the user added to a list (`true`) or took off it (`false`). */
export type AppMarks = Readonly<Record<string, boolean>>;

/**
 * What the user changed and the gateway has not confirmed yet. Only these are written
 * on top of a fresh read, so a change made in another window is never undone.
 */
export interface SettingsChanges {
  readonly language?: Settings['language'];
  readonly theme?: Settings['theme'];
  readonly palette?: Settings['palette'];
  readonly trackingPaused?: boolean;
  readonly excludedApps?: AppMarks;
  readonly systemApps?: AppMarks;
  /** Only the resources the user picked a level for. */
  readonly alertSensitivity?: Partial<AlertSensitivity>;
}

export const NO_CHANGES: SettingsChanges = {};

function marked(list: readonly string[], marks: AppMarks = {}): string[] {
  const kept = list.filter((appId) => marks[appId] !== false);
  const added = Object.keys(marks).filter(
    (appId) => marks[appId] === true && !list.includes(appId),
  );
  return [...kept, ...added];
}

/** The settings with the user's changes on them; everything else stays as it was read. */
export function applyChanges(settings: Settings, changes: SettingsChanges): Settings {
  const { excludedApps, systemApps, alertSensitivity, ...values } = changes;
  // Left out until a level is picked, as the settings themselves leave it out.
  const levels =
    Object.keys(alertSensitivity ?? {}).length === 0
      ? {}
      : {
          alertSensitivity: {
            ...DEFAULT_ALERT_SENSITIVITY,
            ...settings.alertSensitivity,
            ...alertSensitivity,
          },
        };
  return {
    ...settings,
    ...values,
    ...levels,
    privacy: {
      ...settings.privacy,
      excludedApps: marked(settings.privacy.excludedApps, excludedApps),
    },
    systemApps: marked(settings.systemApps, systemApps),
  };
}

/** Adds a change to the ones already waiting; a later choice of the same thing wins. */
export function withChange(pending: SettingsChanges, change: SettingsChanges): SettingsChanges {
  return {
    ...pending,
    ...change,
    excludedApps: { ...pending.excludedApps, ...change.excludedApps },
    systemApps: { ...pending.systemApps, ...change.systemApps },
    alertSensitivity: { ...pending.alertSensitivity, ...change.alertSensitivity },
  };
}

function unsent<T extends object>(pending: T | undefined, sent: T | undefined): T {
  const saved: Readonly<Record<string, unknown>> = { ...sent };
  return Object.fromEntries(
    Object.entries(pending ?? {}).filter(([key, value]) => saved[key] !== value),
  ) as T;
}

/** What is still waiting after `sent` was saved: choices made or altered since then. */
export function withoutSaved(pending: SettingsChanges, sent: SettingsChanges): SettingsChanges {
  const { excludedApps, systemApps, alertSensitivity, ...values } = pending;
  return {
    ...unsent(values, sent),
    excludedApps: unsent(excludedApps, sent.excludedApps),
    systemApps: unsent(systemApps, sent.systemApps),
    alertSensitivity: unsent(alertSensitivity, sent.alertSensitivity),
  };
}

/** Whether anything is still waiting to be saved. */
export function hasChanges({
  excludedApps = {},
  systemApps = {},
  alertSensitivity = {},
  ...values
}: SettingsChanges): boolean {
  return [values, excludedApps, systemApps, alertSensitivity].some(
    (part) => Object.keys(part).length > 0,
  );
}
