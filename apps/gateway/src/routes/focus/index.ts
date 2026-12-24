import { z } from 'zod';

import { SettingsUnavailableError } from '../../core/errors.js';
import { createExclusions, withoutExcludedKnownApps } from '../../core/excluded-apps.js';
import { withoutNeverMuted } from '../../core/never-muted.js';
import { defineHandlers } from '../../core/route-handler.js';
import { readIngestSettingsIfReadable, readSettingsOrDefaults } from '../../core/settings-store.js';
import {
  AlertQueueReply,
  FocusStateReply,
  FocusSummaryReply,
  FocusTransitionReply,
  HeldAlertsReply,
  KnownAppListReply,
  KnownAppsResultReply,
  ProfileListReply,
  ProfileReply,
} from './contracts.js';

/** A `204 No Content` reply carries no body. */
const NoContent = z.undefined();

/**
 * The focus domain, served by the focus service: sessions and their mute and
 * restore commands, profiles, summaries, held alerts and known apps. IDs are UUIDs, already
 * validated, so they are safe as a path segment.
 *
 * The agent receives the commands in its next ingest reply, built from the
 * session this route started; the commands here go to the caller (web or CLI).
 * Both are filtered against the never-muted rule, so no caller is told to mute a system app.
 */
export const handlers = defineHandlers({
  focusStart: async ({ services, settings, log, body }) => {
    const change = await services.call('focus', {
      method: 'POST',
      path: '/start',
      body,
      response: FocusTransitionReply,
    });
    return withoutNeverMuted(change, (await readSettingsOrDefaults(settings, log)).systemApps);
  },
  focusStop: async ({ services, settings, log }) => {
    const change = await services.call('focus', {
      method: 'POST',
      path: '/stop',
      response: FocusTransitionReply,
    });
    return withoutNeverMuted(change, (await readSettingsOrDefaults(settings, log)).systemApps);
  },
  focusState: ({ services }) =>
    services.call('focus', { method: 'GET', path: '/state', response: FocusStateReply }),
  focusExtend: ({ services, body }) =>
    services.call('focus', { method: 'POST', path: '/extend', body, response: FocusStateReply }),
  focusLastSummary: ({ services }) =>
    services.call('focus', {
      method: 'GET',
      path: '/summary',
      response: FocusSummaryReply.nullable(),
    }),
  focusSummary: ({ services, params }) =>
    services.call('focus', {
      method: 'GET',
      path: `/summary/${params.id}`,
      response: FocusSummaryReply,
    }),
  focusHeld: ({ services }) =>
    services.call('focus', { method: 'GET', path: '/held', response: HeldAlertsReply }),
  listProfiles: ({ services }) =>
    services.call('focus', { method: 'GET', path: '/profiles', response: ProfileListReply }),
  createProfile: ({ services, body }) =>
    services.call('focus', { method: 'POST', path: '/profiles', body, response: ProfileReply }),
  updateProfile: ({ services, params, body }) =>
    services.call('focus', {
      method: 'PUT',
      path: `/profiles/${params.id}`,
      body,
      response: ProfileReply,
    }),
  deleteProfile: ({ services, params }) =>
    services.call('focus', {
      method: 'DELETE',
      path: `/profiles/${params.id}`,
      response: NoContent,
    }),
  focusQueue: ({ services }) =>
    services.call('focus', { method: 'GET', path: '/queue', response: AlertQueueReply }),
  listKnownApps: ({ services }) =>
    services.call('focus', { method: 'GET', path: '/known-apps', response: KnownAppListReply }),
  /**
   * Excluded apps never reach focus, and nothing does while tracking is paused. The agent
   * retries while the settings are unreadable.
   */
  reportKnownApps: async ({ services, settings, log, body }) => {
    const current = await readIngestSettingsIfReadable(settings, log);
    if (current === undefined) {
      throw new SettingsUnavailableError();
    }
    if (current.trackingPaused) {
      return { added: 0 };
    }
    const exclusions = createExclusions(current.privacy.excludedApps);
    return services.call('focus', {
      method: 'POST',
      path: '/known-apps',
      body: { items: withoutExcludedKnownApps(body.items, exclusions) },
      response: KnownAppsResultReply,
    });
  },
});
