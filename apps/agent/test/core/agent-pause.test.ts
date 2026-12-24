import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type IngestBatch, type Sample, ThermalSample } from '@deskpulse/shared/ingest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAgent } from '../../src/core/agent.js';
import { createBuffer } from '../../src/core/buffer.js';
import { AgentConfig } from '../../src/core/config.js';
import { createLogger } from '../../src/core/logger.js';
import type { Actuator, Collector, CollectorContext } from '../../src/core/plugin.js';
import { saveTrackingState, TRACKING_STATE_FILE } from '../../src/core/tracking-state.js';
import { SEND_INTERVAL_MS } from '../../src/sender/domain/schedule.js';
import { VirtualTimers } from '../sender/virtual-timers.js';
import { unreachableSessionBus } from '../support/collector-context.js';

const SAMPLE: Sample = ThermalSample.parse({
  kind: 'thermal',
  ts: '2026-11-10T08:00:00.000Z',
  cpuTempC: 50,
  throttled: false,
});
const COLLECT_MS = 5_000;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const SERVER_ERROR = 500;
const OK = { accepted: 0, deliver: [], queued: 0, degraded: [] };
const reply = (body: unknown, status = 200): Response => Response.json(body, { status });

describe('createAgent while tracking is paused', () => {
  let stateDir: string;
  let bufferDir: string;
  let timers: VirtualTimers;
  let batches: IngestBatch[];
  let knownApps: number;
  let answers: (Response | Error)[];
  let whileInFlight: () => Promise<void>;
  let context: CollectorContext | undefined;
  let collect: ReturnType<typeof vi.fn<() => Promise<readonly Sample[]>>>;
  let reset: ReturnType<typeof vi.fn<() => void>>;
  let muted: unknown[];
  let stop: (() => Promise<void>) | undefined;

  beforeEach(async () => {
    stateDir = await mkdtemp(join(tmpdir(), 'deskpulse-pause-'));
    bufferDir = join(stateDir, 'buffer');
    timers = new VirtualTimers();
    batches = [];
    knownApps = 0;
    answers = [];
    whileInFlight = (): Promise<void> => Promise.resolve();
    muted = [];
    context = undefined;
    collect = vi.fn(() => Promise.resolve([SAMPLE]));
    reset = vi.fn<() => void>();
  });

  afterEach(async () => {
    await stop?.();
    stop = undefined;
    vi.unstubAllGlobals();
    await rm(stateDir, { recursive: true, force: true });
  });

  /** Every run ends by arming its next timer, once its file writes and request are done. */
  async function settle(): Promise<void> {
    const before = timers.armedTotal;
    await vi.waitFor(() => {
      expect(timers.armedTotal).toBeGreaterThan(before);
    });
  }

  async function start(): Promise<void> {
    timers.install();
    const collector: Collector = {
      kind: 'collector',
      name: 'fake',
      intervalMs: COLLECT_MS,
      collect,
      reset,
      start: (given): Promise<void> => {
        context = given;
        given.reportKnownApps([{ appId: 'slack', name: 'Slack', source: 'desktop' }]);
        return Promise.resolve();
      },
    };
    const muter: Actuator = {
      kind: 'actuator',
      name: 'muter',
      input: z.unknown(),
      run: (request): Promise<void> => {
        muted.push(request);
        return Promise.resolve();
      },
    };
    const agent = await createAgent({
      config: AgentConfig.parse({}),
      paths: { stateDir, bufferDir },
      logger: createLogger({ level: 'silent' }),
      sessionBus: unreachableSessionBus(),
      collectors: new Map([['fake', collector]]),
      actuators: new Map([['muter', muter]]),
      agentToken: 'test-token',
      agentVersion: '0.0.0',
      fetch: (url, init) => {
        if (url.endsWith('/known-apps')) {
          knownApps += 1;
          return Promise.resolve(reply({ added: 0 }));
        }
        batches.push(JSON.parse(String(init.body)) as IngestBatch);
        const answer = answers.shift() ?? reply(OK);
        return whileInFlight().then(() =>
          answer instanceof Error ? Promise.reject(answer) : answer,
        );
      },
    });
    stop = (): Promise<void> => agent.stop();
    await agent.start();
    // The first send cycle is over once the next one is armed.
    await vi.waitFor(() => {
      expect(timers.armedDelays.some((delay) => delay >= SEND_INTERVAL_MS)).toBe(true);
    });
  }

  async function advance(ms: number): Promise<void> {
    await timers.advanceTo(timers.now + ms, settle);
  }

  async function bufferFiles(): Promise<string[]> {
    return readdir(bufferDir);
  }

  it('collects, buffers and reports nothing, and keeps sending empty batches', async () => {
    await saveTrackingState(join(stateDir, TRACKING_STATE_FILE), true);
    answers = [reply({ ...OK, tracking: 'paused' }), reply({ ...OK, tracking: 'paused' })];

    await start();
    await advance(SEND_INTERVAL_MS);

    expect(batches.map((batch) => batch.samples)).toEqual([[], []]);
    expect(collect).not.toHaveBeenCalled();
    expect(knownApps).toBe(0);
    expect(await bufferFiles()).toEqual([]);
  });

  it('clears the unsent buffer on disk when the gateway says paused', async () => {
    answers = [reply({ ...OK, tracking: 'paused' })];
    // Collected while the request is in flight, so the ack of the sent batch leaves it behind.
    let unsent: string[] = [];
    whileInFlight = async (): Promise<void> => {
      await context?.emit([SAMPLE]);
      unsent = await bufferFiles();
    };

    await start();
    await advance(SEND_INTERVAL_MS);

    expect(unsent).not.toEqual([]);
    expect(await bufferFiles()).toEqual([]);
    const collected = collect.mock.calls.length;
    await advance(SEND_INTERVAL_MS);
    expect(collect).toHaveBeenCalledTimes(collected);
    expect(batches.at(-1)?.samples).toEqual([]);
  });

  it('appends nothing from a collection that was in flight when the pause arrived', async () => {
    answers = [reply({ ...OK, tracking: 'paused' })];
    await start();
    await advance(SEND_INTERVAL_MS);

    await context?.emit([SAMPLE]);

    expect(await bufferFiles()).toEqual([]);
  });

  it('clears a buffer left from before a restart while paused', async () => {
    const buffer = await createBuffer({ stateDir, bufferDir, logger: { warn: () => undefined } });
    await buffer.append([SAMPLE]);
    await saveTrackingState(join(stateDir, TRACKING_STATE_FILE), true);

    await start();

    expect(await bufferFiles()).toEqual([]);
  });

  it('stays paused after a restart, as after a kill', async () => {
    answers = [reply({ ...OK, tracking: 'paused' })];
    await start();
    await advance(SEND_INTERVAL_MS);
    // Never stopped cleanly: what the reply wrote is all the next run has.
    await stop?.();
    collect.mockClear();
    batches = [];

    await start();

    expect(collect).not.toHaveBeenCalled();
    expect(batches[0]?.samples).toEqual([]);
  });

  const UNRESUMING: readonly [string, () => Response | Error][] = [
    ['no tracking field', (): Response => reply(OK)],
    ['an invalid tracking value', (): Response => reply({ ...OK, tracking: 'resume' })],
    ['a malformed reply', (): Response => reply({ tracking: 'active' })],
    ['a 400 from an older gateway', (): Response => reply({ tracking: 'active' }, BAD_REQUEST)],
    ['a 401', (): Response => reply({ ...OK, tracking: 'active' }, UNAUTHORIZED)],
    ['a 500', (): Response => reply({ ...OK, tracking: 'active' }, SERVER_ERROR)],
    ['a timeout', (): Error => new DOMException('timed out', 'TimeoutError')],
  ];

  it.each(UNRESUMING)('stays paused after %s', async (_case, answer) => {
    await saveTrackingState(join(stateDir, TRACKING_STATE_FILE), true);
    answers = [answer()];

    await start();
    await advance(COLLECT_MS * 2);

    expect(batches.length).toBeGreaterThan(0);
    expect(collect).not.toHaveBeenCalled();
    expect(knownApps).toBe(0);
  });

  it('starts paused on a corrupt state file and resumes when the gateway says so', async () => {
    await mkdir(stateDir, { recursive: true });
    await writeFile(join(stateDir, TRACKING_STATE_FILE), 'not json');
    answers = [reply({ ...OK, tracking: 'active' })];

    await start();
    await advance(COLLECT_MS);

    expect(batches[0]?.samples).toEqual([]);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(collect).toHaveBeenCalled();
    expect(knownApps).toBe(1);
  });

  it('stays stopped through a screen lock and unlock', async () => {
    await saveTrackingState(join(stateDir, TRACKING_STATE_FILE), true);
    answers = [reply({ ...OK, tracking: 'paused' }), reply({ ...OK, tracking: 'paused' })];
    await start();

    context?.reportPresence({ locked: true });
    context?.reportPresence({ locked: false });
    await vi.waitFor(() => {
      expect(batches).toHaveLength(2);
    });

    expect(timers.armedDelays).not.toContain(0);
    expect(collect).not.toHaveBeenCalled();
    expect(knownApps).toBe(0);
  });

  it('still hands the mute directive to the muter while paused', async () => {
    const mute = { mute: [], restore: ['slack'], systemApps: [] };
    answers = [reply({ ...OK, tracking: 'paused', mute })];

    await start();
    await advance(SEND_INTERVAL_MS);

    expect(muted).toEqual([mute]);
  });
});
