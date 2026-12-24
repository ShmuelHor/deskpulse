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
/** `org.gnome.Nautilus` has at least a domain, a vendor and a name. */
const REVERSE_DNS_MIN_PARTS = 3;
const REVERSE_DNS_DOMAINS: ReadonlySet<string> = new Set([
  'app',
  'com',
  'de',
  'dev',
  'io',
  'me',
  'net',
  'org',
]);
/** Last parts that name no app: in `org.telegram.desktop` the app is `telegram`. */
const GENERIC_NAMES: ReadonlySet<string> = new Set(['app', 'client', 'desktop']);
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

/** The forms one name is known by: itself, a snap's `name_name` and a reverse-DNS ID's app name. */
function aliases(name: string): string[] {
  const full = normalize(name);
  const parts = full.split('-');
  const half = parts.slice(0, parts.length / 2).join('-');
  const forms = [full];
  if (full === `${half}-${half}`) {
    forms.push(half);
  }
  if (parts.length >= REVERSE_DNS_MIN_PARTS && REVERSE_DNS_DOMAINS.has(parts[0] ?? '')) {
    const generic = GENERIC_NAMES.has(parts.at(-1) ?? '');
    forms.push(generic ? (parts[1] ?? '') : parts.slice(2).join('-'));
    const segment = name.includes('.') ? normalize(name.split('.').at(-1) ?? '') : '';
    if (!GENERIC_NAMES.has(segment)) {
      forms.push(segment);
    }
  }
  return forms.filter((form) => form !== '');
}

export interface Exclusions {
  /** True when a window class, app ID, app name, process or container name is an excluded app. */
  readonly matches: (name: string) => boolean;
}

/** The matcher for the user's excluded apps. */
export function createExclusions(excluded: readonly AppId[]): Exclusions {
  const forms = new Set(excluded.flatMap(aliases));
  return {
    matches: (name): boolean => {
      if (aliases(name).some((form) => forms.has(form))) {
        return true;
      }
      const cut = name.length >= COMM_MAX_LENGTH ? normalize(name) : '';
      return cut !== '' && [...forms].some((form) => form.startsWith(cut));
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
