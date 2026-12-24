import { join } from 'node:path';
import { createIngestClient, type FetchFn } from '../sender/adapters/ingest-client.js';
import { createKnownAppsClient } from '../sender/adapters/known-apps-client.js';
import { createKnownAppsReporter } from '../sender/known-apps-reporter.js';
import { muteOnReply } from '../sender/mute-handler.js';
import { notifyEach, trackOnReply } from '../sender/reply-handlers.js';
import { createSender } from '../sender/sender.js';
import { createBuffer } from './buffer.js';
import type { AgentConfig } from './config.js';
import { logCollectorError } from './error-log.js';
import type { AgentLogger } from './logger.js';
import type { AgentPaths } from './paths.js';
import type { CollectorContext, PluginContext } from './plugin.js';
import { createPresenceTracker } from './presence.js';
import {
  type Registry,
  runActuator,
  scheduleCollectors,
  startPlugins,
  stopPlugins,
} from './registry.js';
import { createScheduler } from './scheduler.js';
import type { SessionBus } from './session-bus.js';
import { createTracking } from './tracking.js';
import { TRACKING_STATE_FILE } from './tracking-state.js';

export const NOTIFIER_ACTUATOR = 'notifier';
export const MUTER_ACTUATOR = 'muter';

export interface AgentDeps {
  readonly config: AgentConfig;
  readonly paths: Pick<AgentPaths, 'stateDir' | 'bufferDir'>;
  readonly logger: AgentLogger;
  readonly sessionBus: SessionBus;
  readonly collectors: Registry<'collector'>;
  readonly actuators: Registry<'actuator'>;
  readonly agentToken: string;
  readonly agentVersion: string;
  readonly fetch?: FetchFn;
}

export interface Agent {
  start(): Promise<void>;
  /** Idempotent. Restores anything the muter changed before it returns. */
  stop(): Promise<void>;
}

/**
 * Wires collectors, buffer, sender and actuators (SPEC §4). Nothing runs until
 * `start`; presence pauses the collectors and the sender together while the
 * screen is locked. A tracking pause stops the collectors and the known-apps
 * reports but not the sender, which has to hear when to resume (SPEC §4.4).
 */
export async function createAgent(deps: AgentDeps): Promise<Agent> {
  const { logger } = deps;
  const buffer = await createBuffer({ ...deps.paths, logger });
  const scheduler = createScheduler({ onError: logCollectorError(logger) });
  const pluginContext: PluginContext = { logger, sessionBus: deps.sessionBus };

  const knownApps = createKnownAppsReporter({
    logger,
    client: createKnownAppsClient({
      gatewayUrl: deps.config.gatewayUrl,
      agentToken: deps.agentToken,
      ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
    }),
  });

  const tracking = await createTracking({
    statePath: join(deps.paths.stateDir, TRACKING_STATE_FILE),
    buffer,
    logger,
    onChange(paused): void {
      if (paused) {
        scheduler.pause();
        knownApps.pause();
        return;
      }
      for (const collector of deps.collectors.values()) {
        collector.reset?.();
      }
      knownApps.repeat();
      if (!tracker.presence.locked) {
        scheduler.resume();
        knownApps.resume();
      }
    },
  });
  if (tracking.paused) {
    knownApps.pause();
  }

  const sender = createSender({
    buffer,
    tracking,
    logger,
    agentVersion: deps.agentVersion,
    client: createIngestClient({
      gatewayUrl: deps.config.gatewayUrl,
      agentToken: deps.agentToken,
      ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
    }),
    replyHandlers: [
      // First, so the pause holds before anything else acts on the reply.
      trackOnReply(tracking),
      notifyEach(NOTIFIER_ACTUATOR, (alert) =>
        runActuator(deps.actuators, NOTIFIER_ACTUATOR, { alert }, pluginContext),
      ),
      muteOnReply(MUTER_ACTUATOR, (request) =>
        runActuator(deps.actuators, MUTER_ACTUATOR, request, pluginContext),
      ),
    ],
  });

  const tracker = createPresenceTracker({
    pause(): void {
      scheduler.pause();
      sender.pause();
      knownApps.pause();
    },
    resume(): void {
      sender.resume();
      if (!tracking.paused) {
        scheduler.resume();
        knownApps.resume();
      }
    },
  });
  const collectorContext: CollectorContext = {
    ...pluginContext,
    // Checked as the sample arrives, so a collection that was in flight appends nothing.
    emit: (samples) => (tracking.paused ? Promise.resolve() : buffer.append(samples)),
    reportKnownApps: (apps) => {
      knownApps.report(apps);
    },
    presence: tracker.presence,
    reportPresence: (update) => {
      tracker.report(update);
    },
  };
  const onPluginError = (name: string, error: unknown): void => {
    logger.error(
      { plugin: name, error: error instanceof Error ? error.name : typeof error },
      'plugin failed to stop',
    );
  };
  let stopped = false;

  return {
    async start(): Promise<void> {
      // Actuators first: the muter restores what a crash left muted before any focus command.
      await startPlugins(deps.actuators.values(), collectorContext);
      await startPlugins(deps.collectors.values(), collectorContext);
      scheduleCollectors(scheduler, deps.collectors, collectorContext);
      scheduler.start();
      if (tracking.paused) {
        scheduler.pause();
      }
      sender.start();
      logger.info(
        { collectors: deps.collectors.size, actuators: deps.actuators.size },
        'agent started',
      );
    },
    async stop(): Promise<void> {
      if (stopped) {
        return;
      }
      stopped = true;
      scheduler.stop();
      await sender.stop();
      await knownApps.stop();
      await stopPlugins(deps.collectors.values(), onPluginError);
      await stopPlugins(deps.actuators.values(), onPluginError);
      deps.sessionBus.close();
      logger.info('agent stopped');
    },
  };
}
