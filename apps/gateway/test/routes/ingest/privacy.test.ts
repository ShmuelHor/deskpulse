import { alertFixture, focusActiveFixture, profileFixture } from '@deskpulse/shared/fixtures/data';
import type { IngestBatch } from '@deskpulse/shared/ingest';
import type { Settings } from '@deskpulse/shared/settings';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, type SettingsStore } from '../../../src/core/settings-store.js';
import { handlers as focusHandlers } from '../../../src/routes/focus/index.js';
import { handlers as ingestHandlers } from '../../../src/routes/ingest/index.js';
import { agentHeaders } from '../../gateway-harness.js';
import { STATUS } from '../../harness.js';
import { memorySettings } from '../../memory-settings.js';
import { type CallKey, type RecordedCall, routeHarness } from '../route-harness.js';
import { batterySample, pressureSample, windowSample } from './samples.js';

const BATCH: IngestBatch = {
  agentVersion: '0.1.0',
  samples: [windowSample, batterySample, pressureSample],
};
const EMPTY: IngestBatch = { agentVersion: '0.1.0', samples: [] };

const REPLIES: Partial<Record<CallKey, unknown>> = {
  'sessions POST /samples': { accepted: 1, late: 0, closed: [] },
  'battery POST /samples': { accepted: 1, duplicates: 0, alerts: [] },
  'system POST /samples': { accepted: 1, late: 0, alerts: [] },
  'focus POST /route': { deliver: [], queued: 0, rateLimited: 0, summary: null },
  'focus GET /state': focusActiveFixture,
  'focus GET /profiles': { items: [profileFixture] },
  'focus GET /known-apps': { items: [] },
  'focus POST /known-apps': { added: 1 },
};

const paused: Settings = { ...DEFAULT_SETTINGS, trackingPaused: true };
const excluding: Settings = {
  ...DEFAULT_SETTINGS,
  privacy: { excludedApps: [windowSample.wmClass] },
};

const rejected: SettingsStore = {
  ...memorySettings(),
  readIngestSettings: () => Promise.reject(new Error('db down')),
};
/** A stored row that no longer matches the schema fails the read the same way. */
const invalid: SettingsStore = {
  ...memorySettings(),
  readIngestSettings: () => Promise.reject(new TypeError('invalid settings row')),
};

describe('POST /v1/ingest and the privacy settings', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function ingest(
    settings: SettingsStore,
    batch: IngestBatch,
    replies: Partial<Record<CallKey, unknown>> = REPLIES,
  ): Promise<{ response: LightMyRequestResponse; calls: RecordedCall[] }> {
    const harness = await routeHarness(ingestHandlers, replies, settings);
    app = harness.app;
    const response = await app.inject({
      method: 'POST',
      url: '/v1/ingest',
      headers: agentHeaders,
      payload: batch,
    });
    return { response, calls: harness.calls };
  }

  it('discards a batch while paused: 2xx, no data service, no alert, `paused`', async () => {
    const { response, calls } = await ingest(memorySettings(paused), BATCH);

    expect(response.statusCode).toBe(STATUS.OK);
    expect(response.json()).toMatchObject({ accepted: 0, deliver: [], tracking: 'paused' });
    expect(calls.filter((call) => !call.key.startsWith('focus '))).toEqual([]);
    expect(calls).toContainEqual({ key: 'focus POST /route', body: { alerts: [] } });
    // A focus mute in progress is still described, so the agent can restore it.
    expect(response.json().mute).toBeDefined();
  });

  it('answers an empty batch `paused` while paused', async () => {
    const { response } = await ingest(memorySettings(paused), EMPTY);

    expect(response.json()).toMatchObject({ tracking: 'paused' });
  });

  it('says `active` only in reply to an empty batch', async () => {
    const empty = await ingest(memorySettings(), EMPTY);
    await app?.close();
    const full = await ingest(memorySettings(), BATCH);

    expect(empty.response.json()).toMatchObject({ tracking: 'active' });
    expect(full.response.json()).not.toHaveProperty('tracking');
  });

  it('treats a missing settings row, which reads as the defaults, as not paused', async () => {
    const { response } = await ingest(memorySettings(DEFAULT_SETTINGS), EMPTY);

    expect(response.json()).toMatchObject({ tracking: 'active' });
  });

  it.each([
    ['the read is rejected', rejected],
    ['the row is invalid', invalid],
  ])('says nothing about tracking when %s', async (_case, settings) => {
    const empty = await ingest(settings, EMPTY);
    await app?.close();
    const full = await ingest(settings, BATCH);

    expect(empty.response.statusCode).toBe(STATUS.OK);
    expect(empty.response.json()).not.toHaveProperty('tracking');
    expect(full.response.statusCode).toBe(STATUS.UNAVAILABLE);
    expect(full.response.json()).not.toHaveProperty('tracking');
    expect(full.calls).toEqual([]);
  });

  it.each([
    ['the read is rejected', rejected],
    ['the row is invalid', invalid],
  ])('sends no mute decision during focus when %s', async (_case, settings) => {
    const { response } = await ingest(settings, EMPTY);

    expect(response.statusCode).toBe(STATUS.OK);
    expect(response.json()).not.toHaveProperty('mute');
    expect(response.json()).toMatchObject({ degraded: [] });
  });

  it('keeps an excluded app from every service', async () => {
    const { calls } = await ingest(memorySettings(excluding), BATCH);

    expect(JSON.stringify(calls)).not.toContain(windowSample.wmClass);
    expect(calls).toContainEqual({
      key: 'system POST /samples',
      body: { thresholds: DEFAULT_SETTINGS.thresholds, samples: [pressureSample] },
    });
  });

  it('takes an excluded app out of the alerts a service raises', async () => {
    const alert = { ...alertFixture, params: { comm: windowSample.wmClass, peak: 1 } };
    const { calls } = await ingest(memorySettings(excluding), BATCH, {
      ...REPLIES,
      'system POST /samples': { accepted: 1, late: 0, alerts: [alert] },
    });

    expect(calls).toContainEqual({
      key: 'focus POST /route',
      body: { alerts: [{ ...alert, params: { peak: 1 } }] },
    });
  });
});

describe('POST /v1/focus/known-apps and the excluded apps', () => {
  const report = {
    items: [
      { appId: windowSample.wmClass, name: 'Hidden', source: 'desktop' },
      { appId: 'slack', name: 'Slack', source: 'desktop' },
    ],
  };

  async function send(settings: SettingsStore): Promise<{ status: number; calls: RecordedCall[] }> {
    const harness = await routeHarness(focusHandlers, REPLIES, settings);
    const response = await harness.app.inject({
      method: 'POST',
      url: '/v1/focus/known-apps',
      headers: agentHeaders,
      payload: report,
    });
    await harness.app.close();
    return { status: response.statusCode, calls: harness.calls };
  }

  it('forwards only the apps that are not excluded', async () => {
    const { calls } = await send(memorySettings(excluding));

    expect(calls).toEqual([{ key: 'focus POST /known-apps', body: { items: [report.items[1]] } }]);
  });

  it('drops the report while tracking is paused', async () => {
    const { status, calls } = await send(memorySettings(paused));

    expect(status).toBe(STATUS.OK);
    expect(calls).toEqual([]);
  });

  it('forwards nothing while the settings cannot be read, so the agent retries', async () => {
    const { status, calls } = await send(rejected);

    expect(status).toBe(STATUS.UNAVAILABLE);
    expect(calls).toEqual([]);
  });
});
