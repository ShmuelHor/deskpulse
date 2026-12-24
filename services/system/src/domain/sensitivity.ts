import {
  type AlertSensitivity,
  DEFAULT_ALERT_SENSITIVITY,
  type SensitivityLevel,
  type Settings,
} from '@deskpulse/shared/settings';

interface LevelThresholds {
  /** `some avg10` percent. */
  readonly memory: number;
  readonly cpu: number;
  readonly io: number;
  /** CPU temperature in °C. */
  readonly temperature: number;
  /** Percent of the disk in use. */
  readonly disk: { readonly warning: number; readonly critical: number };
}

/** What each alert sensitivity level means (SPEC §5 system). A higher level alerts sooner. */
export const SENSITIVITY_THRESHOLDS: Readonly<Record<SensitivityLevel, LevelThresholds>> = {
  low: { memory: 20, cpu: 60, io: 45, temperature: 100, disk: { warning: 90, critical: 97 } },
  normal: { memory: 10, cpu: 40, io: 30, temperature: 95, disk: { warning: 85, critical: 95 } },
  high: { memory: 5, cpu: 25, io: 20, temperature: 85, disk: { warning: 80, critical: 90 } },
};

/** The values a reading must exceed to count as a problem. */
export interface ConditionThresholds {
  readonly memory: number;
  readonly cpu: number;
  readonly io: number;
  readonly temperature: number;
}

/**
 * The chosen levels decide. Without them the stored numeric thresholds still apply, with the
 * `normal` temperature, so nothing changes for a user who never picked a level.
 */
export function conditionThresholds(
  thresholds: Settings['thresholds'],
  sensitivity: AlertSensitivity | undefined,
): ConditionThresholds {
  if (sensitivity === undefined) {
    const { temperature } = SENSITIVITY_THRESHOLDS[DEFAULT_ALERT_SENSITIVITY.temperature];
    return { ...thresholds, temperature };
  }
  return {
    memory: SENSITIVITY_THRESHOLDS[sensitivity.memory].memory,
    cpu: SENSITIVITY_THRESHOLDS[sensitivity.cpu].cpu,
    io: SENSITIVITY_THRESHOLDS[sensitivity.io].io,
    temperature: SENSITIVITY_THRESHOLDS[sensitivity.temperature].temperature,
  };
}
