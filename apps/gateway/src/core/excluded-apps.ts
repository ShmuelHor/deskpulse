import type { Alert } from '@deskpulse/shared/alerts';
import type { AppId } from '@deskpulse/shared/common';
import type { KnownApp } from '@deskpulse/shared/focus';
import type { Sample } from '@deskpulse/shared/ingest';

/**
 * `privacy.excludedApps`: nothing about these apps reaches a service (SPEC
 * §4.4). One app is named differently by each source (window class, GNOME
 * notification ID, desktop ID, process `comm`), so names are compared in a
 * normalized form. Where that is a guess it errs towards excluding.
 */

/** The kernel cuts `comm` to this many characters. */
const COMM_MAX_LENGTH = 15;
/** Trailing parts that say what kind of thing it is, not which app: they never match alone. */
const GENERIC_PARTS: ReadonlySet<string> = new Set([
  'app',
  'bin',
  'browser',
  'client',
  'default',
  'desktop',
  'linux',
]);
/** What stands in for an excluded app's window sample. It is stored nowhere. */
const HIDDEN_APP: AppId = 'excluded';
const HIDDEN_PID = 1;

/** Lowercase, with every run of other characters as one dash. */
function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function withoutGenericTail(parts: readonly string[]): readonly string[] {
  let end = parts.length;
  while (end > 1 && GENERIC_PARTS.has(parts[end - 1] ?? '')) {
    end -= 1;
  }
  return parts.slice(0, end);
}

/**
 * The ways one whole name is written: as it is, without a snap's doubled `name_name`, and
 * without generic trailing parts (`org.telegram.desktop`).
 */
function wholeForms(name: string): string[] {
  const full = normalize(name);
  if (full === '') {
    return [];
  }
  const parts = full.split('-');
  const half = parts.slice(0, parts.length / 2).join('-');
  const whole = full === `${half}-${half}` ? [full, half] : [full];
  return whole.flatMap((form) => [form, withoutGenericTail(form.split('-')).join('-')]);
}

/**
 * The app names a longer ID ends with, read from its own parts: `us-zoom-zoom` ends with
 * `zoom`, and `com-github-someone-teams-for-linux` with `teams-for-linux`. A publisher's part
 * is never taken alone, and neither is a generic one.
 */
function namesWithin(form: string): string[] {
  const parts = form.split('-');
  const core = withoutGenericTail(parts);
  const last = core.at(-1) ?? '';
  const single = parts.length > 1 && !GENERIC_PARTS.has(last) ? [last] : [];
  const longer = parts
    .map((_part, start) => parts.slice(start))
    .slice(1, -1)
    .filter((tail) => tail.some((part) => !GENERIC_PARTS.has(part)))
    .map((tail) => tail.join('-'));
  return [...single, ...longer];
}

export interface Exclusions {
  /** True when a window class, app ID, app name, process or container name is an excluded app. */
  readonly matches: (name: string) => boolean;
}

/**
 * The matcher for the user's excluded apps. Two names are one app when they are written the
 * same, or when one is what the other ends with. Two long IDs that only end alike stay apart.
 */
export function createExclusions(excluded: readonly AppId[]): Exclusions {
  const whole = new Set(excluded.flatMap(wholeForms));
  const within = new Set([...whole].flatMap(namesWithin));
  const known = [...whole, ...within];
  return {
    matches: (name): boolean => {
      const seen = wholeForms(name);
      if (
        seen.some(
          (form) =>
            whole.has(form) ||
            within.has(form) ||
            namesWithin(form).some((part) => whole.has(part)),
        )
      ) {
        return true;
      }
      const cut = name.length >= COMM_MAX_LENGTH ? normalize(name) : '';
      return cut !== '' && known.some((form) => form.startsWith(cut));
    },
  };
}

export interface KeptSamples {
  readonly samples: Sample[];
  /** The excluded apps' processes seen in this batch, which `comm` alone may not reveal. */
  readonly pids: ReadonlySet<number>;
}

/**
 * The batch without anything about the excluded apps. An excluded window
 * sample becomes an anonymous "screen locked" one rather than being removed:
 * sessions then ends the previous app's session there, instead of counting the
 * excluded app's time as that app's.
 */
export function withoutExcludedSamples(
  samples: readonly Sample[],
  exclusions: Exclusions,
): KeptSamples {
  const pids = new Set(
    samples.flatMap((sample) =>
      sample.kind === 'window' && exclusions.matches(sample.wmClass) ? [sample.pid] : [],
    ),
  );
  const kept = samples.map((sample): Sample => {
    if (sample.kind === 'window') {
      return exclusions.matches(sample.wmClass)
        ? { ...sample, wmClass: HIDDEN_APP, pid: HIDDEN_PID, locked: true }
        : sample;
    }
    if (sample.kind !== 'processes') {
      return sample;
    }
    return {
      ...sample,
      processes: sample.processes.filter(
        ({ pid, comm, container }) =>
          !pids.has(pid) &&
          !exclusions.matches(comm) &&
          (container === undefined || !exclusions.matches(container)),
      ),
    };
  });
  return { samples: kept, pids };
}

/**
 * Alerts without the excluded apps. A service can still blame one from data
 * stored before it was excluded. A resource alert stays without its culprit;
 * a memory leak is about that one process, so it is dropped.
 */
export function withoutExcludedAlerts(
  alerts: readonly Alert[],
  exclusions: Exclusions,
  pids: ReadonlySet<number>,
): Alert[] {
  return alerts.flatMap((alert) => {
    const { comm, culprit, pid, ...rest } = alert.params;
    const named = [comm, culprit].some(
      (name) => typeof name === 'string' && exclusions.matches(name),
    );
    if (!named && !(typeof pid === 'number' && pids.has(pid))) {
      return [alert];
    }
    return alert.type === 'memory-leak' ? [] : [{ ...alert, params: rest }];
  });
}

/** The app catalog without the excluded apps, matched by ID or by name. */
export function withoutExcludedKnownApps(
  apps: readonly KnownApp[],
  exclusions: Exclusions,
): KnownApp[] {
  return apps.filter(
    (app) => !exclusions.matches(app.appId) && (app.name === null || !exclusions.matches(app.name)),
  );
}
