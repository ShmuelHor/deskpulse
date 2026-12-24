import { alertFixture } from '@deskpulse/shared/fixtures/data';
import type { Sample } from '@deskpulse/shared/ingest';
import { describe, expect, it } from 'vitest';

import { type Pause, withoutPausedAlerts, withoutPausedSamples } from '../../src/core/pauses.js';
import {
  batterySample,
  pressureSample,
  thermalSample,
  windowSample,
} from '../routes/ingest/samples.js';

const FROM = Date.parse('2026-11-10T08:00:00.000Z');
const PAUSE_MS = 600_000;
const TO = FROM + PAUSE_MS;
const PRESSURE_MS = 10_000;
const THERMAL_MS = 35_000;
const PROCESSES_MS = 305_000;
const SHORT_MS = 1_000;
const AFTER_SHORT_MS = 5_000;
const PAUSE: Pause = { fromMs: FROM, toMs: TO };

function at<T extends Sample>(sample: T, ms: number): T {
  return { ...sample, ts: new Date(ms).toISOString() };
}

const processes: Sample = { kind: 'processes', ts: windowSample.ts, processes: [] };

describe('withoutPausedSamples', () => {
  it('keeps samples just before and just after the pause', () => {
    const samples = [at(batterySample, FROM - 1), at(batterySample, TO + 1)];

    expect(withoutPausedSamples(samples, [PAUSE])).toEqual(samples);
  });

  it('drops what was taken during the pause, its edges included', () => {
    const samples = [at(batterySample, FROM), at(batterySample, TO)];

    expect(withoutPausedSamples(samples, [PAUSE])).toEqual([]);
  });

  it('turns a paused window into an anonymous locked sample', () => {
    const [kept] = withoutPausedSamples([at(windowSample, FROM + 1)], [PAUSE]);

    expect(kept).toMatchObject({ wmClass: 'excluded', pid: 1, locked: true });
  });

  it.each([
    ['pressure', pressureSample, PRESSURE_MS],
    ['thermal', thermalSample, THERMAL_MS],
    ['processes', processes, PROCESSES_MS],
  ])('drops a %s sample whose measured span reaches into the pause', (_kind, sample, span) => {
    const inside = at(sample, TO + span);
    const clear = at(sample, TO + span + 1);

    expect(withoutPausedSamples([inside, clear], [PAUSE])).toEqual([clear]);
  });

  it('drops a span that covers a whole short pause', () => {
    const short: Pause = { fromMs: FROM, toMs: FROM + SHORT_MS };

    expect(withoutPausedSamples([at(pressureSample, FROM + AFTER_SHORT_MS)], [short])).toEqual([]);
  });

  it('treats an open pause as lasting from its start on', () => {
    const open: Pause = { fromMs: FROM, toMs: null };

    expect(withoutPausedSamples([at(batterySample, TO)], [open])).toEqual([]);
  });
});

describe('withoutPausedAlerts', () => {
  it('drops an alert dated inside a pause and keeps the others', () => {
    const inside = { ...alertFixture, ts: new Date(FROM + 1).toISOString() };
    const after = { ...alertFixture, ts: new Date(TO + 1).toISOString() };

    expect(withoutPausedAlerts([inside, after], [PAUSE])).toEqual([after]);
  });
});
