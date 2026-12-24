import {
  AlertQueue,
  FocusChange,
  FocusState,
  FocusSummary,
  HeldAlerts,
  KnownAppList,
  KnownAppsResult,
  Profile,
  ProfileList,
} from '@deskpulse/shared/focus';
import { z } from 'zod';

/**
 * The gateway side of the focus service contracts. Replies are parsed loosely:
 * a field the service adds later is dropped, one that is missing or malformed
 * fails the call.
 */

const [inactive, active] = FocusState.options;

/** `focus GET /state` and `POST /extend` reply. */
export const FocusStateReply = z.discriminatedUnion('active', [
  z.object(inactive.shape),
  z.object(active.shape),
]);

/** `focus POST /start` and `POST /stop` reply. */
export const FocusTransitionReply = z.object({
  state: FocusStateReply,
  commands: FocusChange.shape.commands,
});
export type FocusTransitionReply = z.infer<typeof FocusTransitionReply>;

export const ProfileReply = z.object(Profile.shape);
export const ProfileListReply = z.object(ProfileList.shape);
export const FocusSummaryReply = z.object(FocusSummary.shape);
export const HeldAlertsReply = z.object(HeldAlerts.shape);
export const AlertQueueReply = z.object(AlertQueue.shape);
export const KnownAppListReply = z.object(KnownAppList.shape);
export const KnownAppsResultReply = z.object(KnownAppsResult.shape);
