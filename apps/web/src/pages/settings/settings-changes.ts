import type { Settings } from '@deskpulse/shared/settings';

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
  const { excludedApps, systemApps, ...values } = changes;
  return {
    ...settings,
    ...values,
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
  };
}

function unsentMarks(pending: AppMarks = {}, sent: AppMarks = {}): AppMarks {
  return Object.fromEntries(Object.entries(pending).filter(([appId, on]) => sent[appId] !== on));
}

/** What is still waiting after `sent` was saved: choices made or altered since then. */
export function withoutSaved(pending: SettingsChanges, sent: SettingsChanges): SettingsChanges {
  const { excludedApps, systemApps, ...values } = pending;
  const unsent = Object.fromEntries(
    Object.entries(values).filter(([key, value]) => sent[key as keyof typeof values] !== value),
  ) as typeof values;
  return {
    ...unsent,
    excludedApps: unsentMarks(excludedApps, sent.excludedApps),
    systemApps: unsentMarks(systemApps, sent.systemApps),
  };
}

/** Whether anything is still waiting to be saved. */
export function hasChanges({
  excludedApps = {},
  systemApps = {},
  ...values
}: SettingsChanges): boolean {
  return [values, excludedApps, systemApps].some((part) => Object.keys(part).length > 0);
}
