import { z } from 'zod';
import { AppId, ClockTime, Percent } from './common.js';
import { LIMITS } from './limits.js';

export const Language = z.enum(['he', 'en']);
export type Language = z.infer<typeof Language>;

export const Theme = z.enum(['system', 'light', 'dark']);
export type Theme = z.infer<typeof Theme>;

/** The ten color palettes the user can pick (docs/DESIGN.md §2). */
export const PaletteId = z.enum([
  'stone-mustard',
  'navy',
  'violet',
  'berry',
  'ocean',
  'crimson',
  'plum',
  'dusty-rose',
  'indigo',
  'graphite',
]);
export type PaletteId = z.infer<typeof PaletteId>;

export const DEFAULT_PALETTE: PaletteId = 'stone-mustard';

/** How readily a resource raises its alert; the thresholds per level are in SPEC §5 system. */
export const SensitivityLevel = z.enum(['low', 'normal', 'high']);
export type SensitivityLevel = z.infer<typeof SensitivityLevel>;

export const AlertSensitivity = z.strictObject({
  memory: SensitivityLevel,
  cpu: SensitivityLevel,
  io: SensitivityLevel,
  temperature: SensitivityLevel,
  disk: SensitivityLevel,
});
export type AlertSensitivity = z.infer<typeof AlertSensitivity>;

export const DEFAULT_ALERT_SENSITIVITY: Readonly<AlertSensitivity> = {
  memory: 'normal',
  cpu: 'normal',
  io: 'normal',
  temperature: 'normal',
  disk: 'normal',
};

/** `gateway.settings`, the only data the gateway owns (SPEC §5 gateway). */
export const Settings = z.strictObject({
  language: Language,
  theme: Theme,
  palette: PaletteId,
  /** The user paused tracking: the agent collects and buffers nothing (SPEC §4.4). */
  trackingPaused: z.boolean(),
  privacy: z.strictObject({
    /** Apps that are not tracked at all. */
    excludedApps: z.array(AppId).max(LIMITS.listSize),
  }),
  /** `some avg10` thresholds that open an incident. Defaults: memory 10, cpu 40, io 30. */
  thresholds: z.strictObject({ memory: Percent, cpu: Percent, io: Percent }),
  /**
   * Absent means `DEFAULT_ALERT_SENSITIVITY`. It is left out until chosen, because an already
   * open web tab rejects a key it does not know, and may send settings without it.
   */
  alertSensitivity: AlertSensitivity.optional(),
  /** Apps that must never be muted, on top of the built-in list in SPEC §4.2. */
  systemApps: z.array(AppId).max(LIMITS.listSize),
  quietHours: z.discriminatedUnion('enabled', [
    z.strictObject({ enabled: z.literal(false) }),
    z.strictObject({ enabled: z.literal(true), start: ClockTime, end: ClockTime }),
  ]),
});
export type Settings = z.infer<typeof Settings>;
