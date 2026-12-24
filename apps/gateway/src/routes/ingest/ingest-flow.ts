import type { Alert } from '@deskpulse/shared/alerts';
import type { AppId, ServiceName } from '@deskpulse/shared/common';
import { FocusState, type MuteDirective, type Profile } from '@deskpulse/shared/focus';
import { type IngestBatch, IngestResult, type TrackingState } from '@deskpulse/shared/ingest';
import { appsFirstSeenAfterFirstSync } from '@deskpulse/shared/known-apps';
import { LIMITS } from '@deskpulse/shared/limits';
import type { FastifyBaseLogger } from 'fastify';

import { SettingsUnavailableError } from '../../core/errors.js';
import {
  createExclusions,
  withoutExcludedAlerts,
  withoutExcludedSamples,
} from '../../core/excluded-apps.js';
import { withoutPausedAlerts, withoutPausedSamples } from '../../core/pauses.js';
import type { RouteHandler } from '../../core/route-handler.js';
import { orDegraded, type ServiceClient } from '../../core/service-client.js';
import {
  DEFAULT_SETTINGS,
  type IngestSettings,
  readIngestSettingsIfReadable,
  type SettingsStore,
} from '../../core/settings-store.js';
import {
  AlertingReply,
  type ClosedSession,
  CountedReply,
  KnownAppsReply,
  ProfilesReply,
  RouteReply,
  SessionsReply,
} from './contracts.js';
import { buildMuteDirective } from './mute-directive.js';
import { splitBatch } from './split-batch.js';

/** What the system service's `POST /samples` needs to know about when to alert. */
export type AlertingChoices = Pick<IngestSettings, 'thresholds' | 'alertSensitivity'>;

export type AlertingProvider = () => Promise<AlertingChoices>;

/** The apps the user never wants muted (`Settings.systemApps`). */
export type SystemAppsProvider = () => Promise<readonly AppId[]>;

/** What the user keeps out of DeskPulse, now and in the past (SPEC §4.4). */
export type PrivacyChoices = Pick<IngestSettings, 'trackingPaused' | 'privacy' | 'pauses'>;

export interface IngestDeps {
  /** `undefined` when the settings cannot be read, which is not the same as "nothing chosen". */
  readonly privacy: () => Promise<PrivacyChoices | undefined>;
  readonly alerting: AlertingProvider;
  readonly systemApps: SystemAppsProvider;
}

/**
 * What ingest reads from `gateway.settings`, once per batch. For the thresholds
 * and system apps the defaults stand in when it cannot be read; the privacy
 * choices have no safe default, so they come back as `undefined`.
 */
export function settingsDeps(settings: SettingsStore, log: FastifyBaseLogger): IngestDeps {
  let current: Promise<IngestSettings | undefined> | undefined;
  const read = (): Promise<IngestSettings | undefined> => {
    current ??= readIngestSettingsIfReadable(settings, log);
    return current;
  };
  return {
    privacy: read,
    alerting: async (): Promise<AlertingChoices> => {
      const { thresholds, alertSensitivity } = (await read()) ?? DEFAULT_SETTINGS;
      return { thresholds, ...(alertSensitivity === undefined ? {} : { alertSensitivity }) };
    },
    systemApps: async () => ((await read()) ?? DEFAULT_SETTINGS).systemApps,
  };
}

/** Stores the batch's samples. A failure here fails the batch, so the agent keeps it and retries. */
async function storeSamples(
  services: ServiceClient,
  deps: IngestDeps,
  batch: Parameters<typeof splitBatch>[0],
): Promise<{ accepted: number; closed: readonly ClosedSession[]; alerts: Alert[] }> {
  const { windows, battery, system } = splitBatch(batch);
  const [sessions, batteryReply, systemReply] = await Promise.all([
    windows.length === 0
      ? null
      : services.call('sessions', {
          method: 'POST',
          path: '/samples',
          body: { samples: windows },
          response: SessionsReply,
        }),
    battery.length === 0
      ? null
      : services.call('battery', {
          method: 'POST',
          path: '/samples',
          body: { samples: battery },
          response: AlertingReply,
        }),
    system.length === 0
      ? null
      : deps.alerting().then((alerting) =>
          services.call('system', {
            method: 'POST',
            path: '/samples',
            body: { ...alerting, samples: system },
            response: AlertingReply,
          }),
        ),
  ]);
  return {
    accepted:
      (sessions?.accepted ?? 0) + (batteryReply?.accepted ?? 0) + (systemReply?.accepted ?? 0),
    closed: sessions?.closed ?? [],
    alerts: [...(batteryReply?.alerts ?? []), ...(systemReply?.alerts ?? [])],
  };
}

/**
 * Hands closed sessions to reports.
 *
 * Reports is a data owner, so a failure fails the batch. The agent resends it,
 * sessions hands the same closed sessions back and reports counts each session
 * id once, so nothing is lost or counted twice.
 */
async function countClosed(
  services: ServiceClient,
  closed: readonly ClosedSession[],
): Promise<void> {
  if (closed.length === 0) {
    return;
  }
  await services.call('reports', {
    method: 'POST',
    path: '/sessions',
    body: { sessions: closed },
    response: CountedReply,
  });
}

/**
 * Asks focus to decide each alert and reads its state. When focus is down the
 * alerts are delivered as they are: a missed battery warning costs more than
 * one that is not held back, and no mute decision is sent.
 */
async function decide(
  services: ServiceClient,
  deps: IngestDeps,
  alerts: readonly Alert[],
): Promise<{ deliver: Alert[]; queued: number; mute?: MuteDirective; degradedBy: boolean }> {
  // Services cap a request at one list, so a flood is cut rather than rejected.
  const routed = alerts.slice(0, LIMITS.listSize);
  const route = await orDegraded('focus', () =>
    services.call('focus', {
      method: 'POST',
      path: '/route',
      body: { alerts: routed },
      response: RouteReply,
    }),
  );
  if (route.value === null) {
    return { deliver: routed, queued: 0, degradedBy: true };
  }
  const mute = await readMute(services, deps);
  return {
    deliver: route.value.deliver,
    queued: route.value.queued,
    ...(mute === null ? {} : { mute }),
    degradedBy: mute === null,
  };
}

/** The apps "mute new apps" adds to the mute list, read only when the active profile has it on. */
async function readKnownApps(
  services: ServiceClient,
  state: FocusState,
  profiles: readonly Profile[],
): Promise<AppId[] | null> {
  const active = state.active ? profiles.find((profile) => profile.id === state.profileId) : null;
  if (active?.muteNewApps !== true) {
    return [];
  }
  const known = await orDegraded('focus', () =>
    services.call('focus', { method: 'GET', path: '/known-apps', response: KnownAppsReply }),
  );
  return known.value === null ? null : appsFirstSeenAfterFirstSync(known.value.items);
}

async function readMute(services: ServiceClient, deps: IngestDeps): Promise<MuteDirective | null> {
  // After `/route`, which closes a session that has run out.
  const state = await orDegraded('focus', () =>
    services.call('focus', { method: 'GET', path: '/state', response: FocusState }),
  );
  if (state.value === null) {
    return null;
  }
  const profiles = state.value.active
    ? await orDegraded('focus', () =>
        services.call('focus', { method: 'GET', path: '/profiles', response: ProfilesReply }),
      )
    : { value: { items: [] } };
  if (profiles.value === null) {
    return null;
  }
  const known = await readKnownApps(services, state.value, profiles.value.items);
  if (known === null) {
    return null;
  }
  return buildMuteDirective(state.value, profiles.value.items, await deps.systemApps(), known);
}

/**
 * What the reply says about the pause. `active` goes only to an empty batch,
 * which only an agent that knows the field sends: an older one drops any reply
 * that carries it. Unreadable settings say nothing, so they never resume.
 */
function trackingFor(
  privacy: PrivacyChoices | undefined,
  batch: IngestBatch,
): TrackingState | undefined {
  if (privacy === undefined) {
    return undefined;
  }
  if (privacy.trackingPaused) {
    return 'paused';
  }
  return batch.samples.length === 0 ? 'active' : undefined;
}

/**
 * The samples the pauses let through: none while paused, and later none that was measured
 * during a pause. Only their number is logged.
 */
function samplesToKeep(
  privacy: PrivacyChoices | undefined,
  batch: IngestBatch,
  log: FastifyBaseLogger,
): IngestBatch['samples'] {
  if (privacy?.trackingPaused !== true) {
    return withoutPausedSamples(batch.samples, privacy?.pauses ?? []);
  }
  if (batch.samples.length > 0) {
    log.info({ discarded: batch.samples.length }, 'tracking is paused; samples discarded');
  }
  return [];
}

/**
 * `POST /v1/ingest` (SPEC §3): splits the batch across sessions, battery and
 * system; forwards closed sessions to reports; routes every alert
 * through focus; and answers with what to notify now and what to mute.
 *
 * The user's privacy choices are applied first (SPEC §4.4): no sample from a
 * pause reaches a service, and nothing about an excluded app ever does. A
 * batch with samples is refused while the settings cannot be read, so the
 * agent keeps it.
 *
 * Every data owner (sessions, battery, system, reports) is idempotent
 * on a retried batch, so its failure fails the request with a 5xx and the
 * agent resends. Only focus degrades: its alerts fail open.
 */
export function createIngest(deps: IngestDeps): RouteHandler<'ingest'> {
  return async ({ services, body, log }) => {
    const privacy = await deps.privacy();
    if (privacy === undefined && body.samples.length > 0) {
      throw new SettingsUnavailableError();
    }
    const exclusions = createExclusions(privacy?.privacy.excludedApps ?? []);
    const { samples, pids } = withoutExcludedSamples(samplesToKeep(privacy, body, log), exclusions);
    const stored = await storeSamples(services, deps, { ...body, samples });
    await countClosed(services, stored.closed);
    const alerts = withoutPausedAlerts(stored.alerts, privacy?.pauses ?? []);
    const decision = await decide(services, deps, withoutExcludedAlerts(alerts, exclusions, pids));
    const degraded: ServiceName[] = decision.degradedBy ? ['focus'] : [];
    const state = trackingFor(privacy, body);
    const tracking = state === undefined ? {} : { tracking: state };
    const reply = IngestResult.safeParse({
      accepted: stored.accepted,
      deliver: decision.deliver,
      queued: decision.queued,
      degraded,
      ...(decision.mute === undefined ? {} : { mute: decision.mute }),
      ...tracking,
    });
    if (reply.success) {
      return reply.data;
    }
    // The samples are already stored: failing now would make the agent resend
    // them for ever. The agent drops a reply that breaks this same strict
    // schema, so answer with the safe minimum and log the bug (paths only).
    log.error(
      { paths: reply.error.issues.map((issue) => issue.path.map(String).join('.')) },
      'ingest reply broke its contract; answered with a degraded result',
    );
    return {
      accepted: stored.accepted,
      deliver: [],
      queued: 0,
      degraded: ['focus'],
      ...tracking,
    };
  };
}

/** `POST /v1/ingest` with the choices, thresholds and system apps the user saved. */
export const ingest: RouteHandler<'ingest'> = (context) =>
  createIngest(settingsDeps(context.settings, context.log))(context);
