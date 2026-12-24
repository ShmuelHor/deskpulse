import type { Alert } from '@deskpulse/shared/alerts';
import type { ProcessSample } from '@deskpulse/shared/ingest';
import type { Culprit } from '@deskpulse/shared/system';

import type { SampleBatch, SampleResult } from '../contracts.js';
import { incidentAlert, uniqueAlerts } from '../domain/alerts.js';
import { type ConditionTrack, IDLE_TRACK, trackCondition } from '../domain/condition-tracker.js';
import {
  CONDITION_RULES,
  CONDITION_TYPES,
  type ConditionType,
  conditionPoints,
} from '../domain/conditions.js';
import { rankCulprits } from '../domain/culprits.js';
import { type FreshSamples, freshSamples } from '../domain/fresh-samples.js';
import type { IncidentChange } from '../domain/incident.js';
import { LEAK_WINDOW_MS, type LeakCandidate, trackLeaks } from '../domain/memory-leak.js';
import { type ConditionThresholds, conditionThresholds } from '../domain/sensitivity.js';
import { processKey, type SystemStore, type SystemTransaction } from './store.js';

/** Applies the pressure and thermal samples to every condition track. */
async function trackConditions(
  tx: SystemTransaction,
  tracks: Map<ConditionType, ConditionTrack>,
  fresh: FreshSamples,
  thresholds: ConditionThresholds,
): Promise<IncidentChange[]> {
  const open = await tx.openIncidents();
  const points = conditionPoints(fresh.pressure, fresh.thermal, thresholds);
  const changes: IncidentChange[] = [];
  for (const type of CONDITION_TYPES) {
    const result = trackCondition(
      CONDITION_RULES[type],
      tracks.get(type) ?? IDLE_TRACK,
      open.find((incident) => incident.type === type) ?? null,
      points[type],
    );
    tracks.set(type, result.track);
    changes.push(...result.changes);
  }
  await tx.saveTracks(tracks);
  return changes;
}

/** The incident's culprits: the worst processes while it lasted, up to now if it is open. */
async function withCulprits(
  tx: SystemTransaction,
  change: IncidentChange,
  untilMs: number,
): Promise<IncidentChange> {
  const { incident } = change;
  const peaks = await tx.processPeaks(incident.startMs, incident.endMs ?? untilMs);
  return { ...change, incident: { ...incident, culprits: rankCulprits(incident.type, peaks) } };
}

function toCulprit(process: ProcessSample['processes'][number]): Culprit {
  return {
    pid: process.pid,
    comm: process.comm,
    container: process.container ?? null,
    cpuPct: process.cpuPct,
    rssBytes: process.rssBytes,
  };
}

/** Checks every process of the newest process sample for a leak over the last hour. */
async function trackMemoryLeaks(
  tx: SystemTransaction,
  latest: ProcessSample | undefined,
): Promise<IncidentChange[]> {
  if (latest === undefined) {
    return [];
  }
  const atMs = Date.parse(latest.ts);
  const history = await tx.rssHistory(latest.processes, atMs - LEAK_WINDOW_MS, atMs);
  const candidates = latest.processes.map(
    (process): LeakCandidate => ({
      culprit: toCulprit(process),
      history: history.get(processKey(process)) ?? [],
    }),
  );
  const open = (await tx.openIncidents()).filter((incident) => incident.type === 'memory-leak');
  return trackLeaks(open, candidates, atMs);
}

/** Available memory when an incident opened: its near-OOM alert says how little was left. */
function availableAt(fresh: FreshSamples, atMs: number): number | undefined {
  return fresh.pressure.find((sample) => Date.parse(sample.ts) === atMs)?.memAvailablePct;
}

/**
 * Records one batch in one transaction: stores the samples, opens, extends
 * and closes incidents with their culprits, and returns an alert for each
 * incident it opened.
 * Pruning is the nightly retention job's, not this transaction's.
 */
export function recordSamples(store: SystemStore, batch: SampleBatch): Promise<SampleResult> {
  return store.transaction(async (tx) => {
    const tracks = await tx.lockTracks();
    const fresh = freshSamples(batch.samples, await tx.recordedUntil());
    await tx.insertPressure(fresh.pressure);
    await tx.insertProcesses(fresh.processes);

    const changes: IncidentChange[] = [];
    // A new level applies from this batch: an open incident goes on or ends by it.
    const thresholds = conditionThresholds(batch.thresholds, batch.alertSensitivity);
    const lastPointMs = Math.max(
      fresh.recordedUntil.pressure ?? 0,
      fresh.recordedUntil.thermal ?? 0,
    );
    for (const change of await trackConditions(tx, tracks, fresh, thresholds)) {
      changes.push(await withCulprits(tx, change, lastPointMs));
    }
    changes.push(...(await trackMemoryLeaks(tx, fresh.processes.at(-1))));
    const saved = await tx.saveIncidents(changes.map((change) => change.incident));

    for (const kind of ['pressure', 'processes', 'thermal'] as const) {
      const mark = fresh.recordedUntil[kind];
      if (mark !== null) {
        await tx.setRecordedUntil(kind, mark);
      }
    }

    const alerts = changes.flatMap((change, index): Alert[] => {
      const incident = saved[index];
      return change.openedAtMs === null || incident === undefined
        ? []
        : [incidentAlert(incident, change.openedAtMs, availableAt(fresh, change.openedAtMs))];
    });
    return { accepted: fresh.accepted, late: fresh.late, alerts: uniqueAlerts(alerts) };
  });
}
