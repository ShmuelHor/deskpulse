import { z } from 'zod';
import { QueuedAlert } from './alerts.js';
import { AppId, ClockTime, EntityId, Label, Seconds, Timestamp } from './common.js';
import { LIMITS } from './limits.js';

const AppIdList = z.array(AppId).max(LIMITS.listSize);

export const ProfileInput = z.strictObject({
  name: Label,
  mutedApps: AppIdList,
  /** Apps that keep notifying even when `muteNewApps` is on. */
  exceptions: AppIdList,
  muteNewApps: z.boolean(),
});
export type ProfileInput = z.infer<typeof ProfileInput>;

export const Profile = z.strictObject({ id: EntityId, ...ProfileInput.shape });
export type Profile = z.infer<typeof Profile>;

export const ProfileList = z.strictObject({ items: z.array(Profile).max(LIMITS.listSize) });
export type ProfileList = z.infer<typeof ProfileList>;

export const FocusState = z.discriminatedUnion('active', [
  z.strictObject({ active: z.literal(false) }),
  z.strictObject({
    active: z.literal(true),
    /**
     * The running session, the key of its summary once it ends. Optional so a
     * reply from a focus service that predates it still parses during an upgrade.
     */
    sessionId: EntityId.optional(),
    profileId: EntityId,
    startedAt: Timestamp,
    endsAt: Timestamp,
  }),
]);
export type FocusState = z.infer<typeof FocusState>;

/** `POST /v1/focus/start`: a duration or an end time, as in `deskpulse focus <dur|until HH:MM>`. */
export const FocusStart = z.union([
  z.strictObject({
    profileId: EntityId.optional(),
    minutes: z.int().min(1).max(LIMITS.focusMinutes),
  }),
  z.strictObject({ profileId: EntityId.optional(), until: ClockTime }),
]);
export type FocusStart = z.infer<typeof FocusStart>;

/**
 * `POST /v1/focus/extend`: moves the running session's end `minutes` later. The
 * reply is the `FocusState`; with nothing running it changes nothing.
 *
 * A session never runs longer than `LIMITS.focusSessionMinutes` from its start.
 * An extension that would pass that is rejected whole with 409 `CONFLICT`: the
 * session keeps its end, the extension is never shortened to fit.
 */
export const FocusExtend = z.strictObject({
  minutes: z.int().min(1).max(LIMITS.focusMinutes),
});
export type FocusExtend = z.infer<typeof FocusExtend>;

/** What the agent must do to its GNOME settings (SPEC §3 focus start/stop flow). */
export const MuteCommands = z.strictObject({
  mute: AppIdList,
  restore: AppIdList,
});
export type MuteCommands = z.infer<typeof MuteCommands>;

/**
 * The mute decision that rides on an ingest reply (SPEC §3): the commands plus
 * what the agent's muter needs to keep them safe.
 */
export const MuteDirective = MuteCommands.extend({
  /** When the active focus session ends; the muter restores by itself after this. */
  endsAt: Timestamp.optional(),
  /** `Settings.systemApps`: apps that must never be muted. */
  systemApps: AppIdList,
});
export type MuteDirective = z.infer<typeof MuteDirective>;

export const FocusChange = z.strictObject({ state: FocusState, commands: MuteCommands });
export type FocusChange = z.infer<typeof FocusChange>;

const HeldAlertItems = z.array(QueuedAlert).max(LIMITS.listSize);

/**
 * `GET /v1/focus/held`: what the running session holds back, oldest first. Above
 * `LIMITS.listSize` the newest are kept.
 */
export const HeldAlerts = z.strictObject({ items: HeldAlertItems });
export type HeldAlerts = z.infer<typeof HeldAlerts>;

/** @deprecated The reply of `GET /v1/focus/queue`; use {@link HeldAlerts}. */
export const AlertQueue = HeldAlerts;
export type AlertQueue = HeldAlerts;

/**
 * Why a session ended: it reached its end time, the user stopped it, or another
 * session was started over it.
 */
export const FocusEndReason = z.enum(['completed', 'stopped', 'replaced']);
export type FocusEndReason = z.infer<typeof FocusEndReason>;

const FocusSummaryFields = z.strictObject({
  sessionId: EntityId,
  /** `null` once the profile was deleted. */
  profileId: EntityId.nullable(),
  startedAt: Timestamp,
  /** When it really ended, which an early stop puts before the planned end. */
  endedAt: Timestamp,
  durationSeconds: Seconds,
  endReason: FocusEndReason,
  /**
   * What it held back, oldest first: the newest `LIMITS.listSize` of them. Kept as
   * long as the session, so empty always means nothing waited. `null` when they
   * were not recorded, for a session that ended before they were kept per session.
   */
  heldAlerts: HeldAlertItems.nullable(),
  /** How many it held, those not listed included. `null` exactly when `heldAlerts` is. */
  heldAlertsTotal: z.int().min(0).max(LIMITS.heldAlertsTotal).nullable(),
  /** No session that ended in the same week (from Sunday, local time) ran longer. */
  longestThisWeek: z.boolean(),
});

/**
 * A finished focus session: `GET /v1/focus/summary/:id`. A session past its end
 * time is finished, even before anything has closed it. The route answers 404 for
 * a session still running and for an unknown ID.
 */
export const FocusSummary = FocusSummaryFields.refine(
  ({ heldAlerts, heldAlertsTotal }) =>
    heldAlerts === null || heldAlertsTotal === null
      ? heldAlerts === heldAlertsTotal
      : heldAlertsTotal >= heldAlerts.length,
  { path: ['heldAlertsTotal'], message: 'must cover heldAlerts, and be null with it' },
);
export type FocusSummary = z.infer<typeof FocusSummary>;

export const KnownAppSource = z.enum(['desktop', 'gsettings']);
export type KnownAppSource = z.infer<typeof KnownAppSource>;

export const KnownApp = z.strictObject({
  appId: AppId,
  name: Label.nullable(),
  source: KnownAppSource,
  /** Set by the focus service when it lists apps; what makes an app "new". Ignored in a report. */
  firstSeenAt: Timestamp.optional(),
});
export type KnownApp = z.infer<typeof KnownApp>;

export const KnownAppList = z.strictObject({ items: z.array(KnownApp).max(LIMITS.listSize) });
export type KnownAppList = z.infer<typeof KnownAppList>;

/** `POST /v1/focus/known-apps`: the agent's app discovery reports what it found. */
export const KnownAppsReport = KnownAppList;
export type KnownAppsReport = z.infer<typeof KnownAppsReport>;

export const KnownAppsResult = z.strictObject({ added: z.int().min(0).max(LIMITS.listSize) });
export type KnownAppsResult = z.infer<typeof KnownAppsResult>;
