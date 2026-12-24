import { alertFixture } from '@deskpulse/shared/fixtures/data';
import type { Sample } from '@deskpulse/shared/ingest';
import { describe, expect, it } from 'vitest';

import {
  createExclusions,
  withoutExcludedAlerts,
  withoutExcludedKnownApps,
  withoutExcludedSamples,
} from '../../src/core/excluded-apps.js';
import { thermalSample, windowSample } from '../routes/ingest/samples.js';

const PID = 4_321;

function processes(...list: { pid: number; comm: string; container?: string }[]): Sample {
  return {
    kind: 'processes',
    ts: thermalSample.ts,
    processes: list.map((entry) => ({ cpuPct: 1, rssBytes: 1, ioBytesPerSec: 0, ...entry })),
  };
}

describe('createExclusions', () => {
  it.each([
    ['KeePassXC', 'keepassxc'],
    ['org.keepassxc.KeePassXC', 'keepassxc'],
    ['org-keepassxc-keepassxc', 'KeePassXC'],
    ['keepassxc', 'org.keepassxc.KeePassXC'],
    ['org-gnome-nautilus', 'org.gnome.Nautilus'],
    ['firefox-firefox', 'firefox'],
    ['org.telegram.desktop', 'Telegram'],
    ['code', 'code-code'],
    ['gnome-system-monitor', 'gnome-system-mo'],
  ])('excludes %s when it is seen as %s', (excluded, seen) => {
    expect(createExclusions([excluded]).matches(seen)).toBe(true);
  });

  it.each([
    ['keepassxc', 'keepass'],
    ['code', 'codeblocks'],
    ['org.telegram.desktop', 'desktop'],
    ['org.telegram.desktop', 'org.other.desktop'],
  ])('keeps others: excluding %s does not exclude %s', (excluded, seen) => {
    expect(createExclusions([excluded]).matches(seen)).toBe(false);
  });

  it('excludes nothing when the list is empty', () => {
    expect(createExclusions([]).matches('keepassxc')).toBe(false);
  });
});

describe('withoutExcludedSamples', () => {
  const exclusions = createExclusions(['org.keepassxc.KeePassXC']);

  it('turns an excluded window into an anonymous locked sample', () => {
    const sample: Sample = { ...windowSample, wmClass: 'KeePassXC', pid: PID };

    const { samples, pids } = withoutExcludedSamples([sample], exclusions);

    expect(samples).toEqual([
      { kind: 'window', ts: windowSample.ts, wmClass: 'excluded', pid: 1, locked: true },
    ]);
    expect([...pids]).toEqual([PID]);
  });

  it('drops its processes by name, by container and by the pid of its window', () => {
    const batch = [
      { ...windowSample, wmClass: 'KeePassXC', pid: PID },
      processes(
        { pid: 1, comm: 'keepassxc' },
        { pid: PID, comm: 'helper' },
        { pid: 2, comm: 'server', container: 'keepassxc' },
        { pid: 3, comm: 'bash' },
      ),
    ];

    const { samples } = withoutExcludedSamples(batch, exclusions);

    expect(samples[1]).toEqual(processes({ pid: 3, comm: 'bash' }));
  });

  it('keeps samples that name no app', () => {
    expect(withoutExcludedSamples([thermalSample], exclusions).samples).toEqual([thermalSample]);
  });
});

describe('withoutExcludedAlerts', () => {
  const exclusions = createExclusions(['keepassxc']);
  const pressure = {
    ...alertFixture,
    type: 'pressure-incident' as const,
    params: { resource: 'memory', peak: 40, comm: 'keepassxc', pid: PID },
  };

  it('keeps a resource alert without its excluded culprit', () => {
    expect(withoutExcludedAlerts([pressure], exclusions, new Set())).toEqual([
      { ...pressure, params: { resource: 'memory', peak: 40 } },
    ]);
  });

  it('drops a leak alert about an excluded app', () => {
    const leak = { ...pressure, type: 'memory-leak' as const };

    expect(withoutExcludedAlerts([leak], exclusions, new Set())).toEqual([]);
  });

  it('keeps an alert about another app as it is', () => {
    const other = { ...pressure, params: { ...pressure.params, comm: 'bash' } };

    expect(withoutExcludedAlerts([other], exclusions, new Set())).toEqual([other]);
  });
});

describe('withoutExcludedKnownApps', () => {
  it('matches an app by its ID or its name', () => {
    const apps = [
      { appId: 'a1', name: 'KeePassXC', source: 'desktop' as const },
      { appId: 'org-keepassxc-keepassxc', name: null, source: 'gsettings' as const },
      { appId: 'slack', name: 'Slack', source: 'desktop' as const },
    ];

    expect(withoutExcludedKnownApps(apps, createExclusions(['keepassxc']))).toEqual([apps[2]]);
  });
});
