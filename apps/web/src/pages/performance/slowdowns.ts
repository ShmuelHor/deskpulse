import type { Culprit, Incident, IncidentType } from '@deskpulse/shared/system';

const MAJORITY_OF = 2;

/** The incidents a person feels as "the computer got stuck". Heat and leaks have their own widget. */
export type SlowdownType = Extract<IncidentType, 'cpu' | 'memory' | 'io' | 'memory-critical'>;

/** One slowdown, clipped to the day. */
export interface Slowdown {
  readonly id: string;
  readonly type: SlowdownType;
  readonly startMs: number;
  readonly endMs: number;
  readonly ongoing: boolean;
  /** The heaviest process of the resource, when one was recorded. */
  readonly culprit: Culprit | undefined;
}

export interface Window {
  readonly startMs: number;
  readonly endMs: number;
  /** An open incident lasts until now. */
  readonly nowMs: number;
}

function isSlowdownType(type: IncidentType): type is SlowdownType {
  return type !== 'thermal' && type !== 'memory-leak';
}

/** Memory filling up and then running out is one resource having one bad moment. */
function resourceOf(type: SlowdownType): string {
  return type === 'memory-critical' ? 'memory' : type;
}

/** Two overlapping slowdowns of one resource as one: the worse type names it. */
function join(first: Slowdown, next: Slowdown): Slowdown {
  const worse = next.type === 'memory-critical' ? next : first;
  return {
    ...first,
    type: worse.type,
    endMs: Math.max(first.endMs, next.endMs),
    ongoing: first.ongoing || next.ongoing,
    culprit: worse.culprit ?? first.culprit ?? next.culprit,
  };
}

/** Takes slowdowns oldest first and merges the ones of the same resource that overlap. */
function mergeByResource(slowdowns: readonly Slowdown[]): Slowdown[] {
  const merged: Slowdown[] = [];
  const latest = new Map<string, number>();
  for (const next of slowdowns) {
    const resource = resourceOf(next.type);
    const at = latest.get(resource);
    const previous = at === undefined ? undefined : merged[at];
    if (at !== undefined && previous !== undefined && next.startMs <= previous.endMs) {
      merged[at] = join(previous, next);
    } else {
      latest.set(resource, merged.length);
      merged.push(next);
    }
  }
  return merged;
}

/** The slowdowns that overlap the window, oldest first, one per episode of a resource. */
export function slowdownsIn(incidents: readonly Incident[], window: Window): Slowdown[] {
  const clipped = incidents
    .flatMap((incident) => {
      const { id, type, culprits } = incident;
      if (!isSlowdownType(type)) {
        return [];
      }
      const ongoing = incident.end === null;
      const startMs = Math.max(Date.parse(incident.start), window.startMs);
      const end = incident.end === null ? window.nowMs : Date.parse(incident.end);
      // One that ended as the window began, such as at midnight, belongs to the day before.
      if (!ongoing && end <= window.startMs) {
        return [];
      }
      const endMs = Math.max(startMs, Math.min(end, window.endMs));
      return [{ id, type, startMs, endMs, ongoing, culprit: culprits[0] }];
    })
    .sort((a, b) => a.startMs - b.startMs);
  return mergeByResource(clipped);
}

/** The time the computer was stuck: overlapping slowdowns count once. */
export function stuckMs(slowdowns: readonly Slowdown[]): number {
  let total = 0;
  let coveredUntil = 0;
  for (const { startMs, endMs } of slowdowns) {
    total += Math.max(0, endMs - Math.max(startMs, coveredUntil));
    coveredUntil = Math.max(coveredUntil, endMs);
  }
  return total;
}

export interface Ranked {
  readonly name: string;
  readonly count: number;
}

/** How many slowdowns each app was the heaviest in, most first. */
export function rankApps(
  slowdowns: readonly Slowdown[],
  nameOf: (culprit: Culprit) => string,
): Ranked[] {
  const counts = new Map<string, number>();
  for (const { culprit } of slowdowns) {
    if (culprit !== undefined) {
      const name = nameOf(culprit);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

/**
 * The app to blame: the heaviest in more than half of all `total` slowdowns, those without a
 * known app included. Otherwise "mostly" would not be true, so none is named.
 */
export function mainCulprit(ranked: readonly Ranked[], total: number): string | undefined {
  const [first] = ranked;
  return first !== undefined && first.count > total / MAJORITY_OF ? first.name : undefined;
}

/** What the day says about heat and memory. */
export interface HeatAndMemory {
  readonly overheated: number;
  /** °C, or undefined on a day without overheating. */
  readonly hottest: number | undefined;
  readonly memoryFilled: number;
  /** The latest suspected leak and its growth in bytes per hour. */
  readonly leak:
    | { readonly culprit: Culprit | undefined; readonly bytesPerHour: number }
    | undefined;
}

/** Sums up the day's incidents that are about heat or memory. */
export function heatAndMemoryOf(incidents: readonly Incident[], window: Window): HeatAndMemory {
  const thermal = incidents.filter((incident) => incident.type === 'thermal');
  const leak = incidents.filter((incident) => incident.type === 'memory-leak').at(-1);
  return {
    overheated: thermal.length,
    hottest: thermal.length === 0 ? undefined : Math.max(...thermal.map(({ peak }) => peak)),
    memoryFilled: slowdownsIn(incidents, window).filter(({ type }) => resourceOf(type) === 'memory')
      .length,
    leak: leak === undefined ? undefined : { culprit: leak.culprits[0], bytesPerHour: leak.peak },
  };
}
