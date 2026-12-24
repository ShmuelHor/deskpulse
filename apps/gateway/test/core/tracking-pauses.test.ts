import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPool } from '@deskpulse/service-kit/database';
import { runMigrations } from '@deskpulse/service-kit/migrations';
import { focusActiveFixture, profileFixture } from '@deskpulse/shared/fixtures/data';
import type { IngestBatch, Sample } from '@deskpulse/shared/ingest';
import type { Settings } from '@deskpulse/shared/settings';
import type { Pool } from 'pg';
import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type DisposablePostgres,
  dockerAvailable,
  startPostgres,
} from '../../../../tests/security/lib/disposable-postgres.js';
import { MIGRATIONS_DIR } from '../../src/core/database.js';
import {
  createSettingsStore,
  DEFAULT_SETTINGS,
  type SettingsStore,
} from '../../src/core/settings-store.js';
import { handlers } from '../../src/routes/ingest/index.js';
import { agentHeaders } from '../gateway-harness.js';
import { STATUS } from '../harness.js';
import { batterySample } from '../routes/ingest/samples.js';
import { type RecordedCall, routeHarness } from '../routes/route-harness.js';

const STARTUP_TIMEOUT_MS = 240_000;
const EARLIER_MIGRATIONS = [
  '1762588800000_create-settings.sql',
  '1762588800001_drop-store-titles-setting.sql',
  '1762588800002_add-palette-setting.sql',
  '1762588800003_add-tracking-paused-setting.sql',
];
const MAX_PAUSES = 1_000;
const HALF_HOUR_MS = 1_800_000;
const AROUND_MS = 1_000;
const PAUSED: Settings = { ...DEFAULT_SETTINGS, trackingPaused: true };
const available = await dockerAvailable();

/** Against a throwaway Postgres: the pauses are recorded by a trigger, so only a real one tells. */
describe.skipIf(!available)('recorded tracking pauses', () => {
  let postgres: DisposablePostgres | undefined;
  let pool: Pool | undefined;
  let before: string | undefined;
  const log = pino({ level: 'silent' });
  const options = { schema: 'gateway' };

  function db(): Pool {
    if (pool === undefined) {
      throw new Error('the database did not start');
    }
    return pool;
  }

  const store = (): SettingsStore => createSettingsStore(db());
  const pauses = async (): Promise<readonly { fromMs: number; toMs: number | null }[]> =>
    (await store().readIngestSettings()).pauses;

  beforeAll(async () => {
    postgres = await startPostgres();
    pool = createPool(
      {
        host: postgres.host,
        port: postgres.port,
        database: 'postgres',
        user: 'gateway',
        schema: 'gateway',
        password: postgres.passwords.gateway,
      },
      'gateway-pauses-test',
    );
    before = await mkdtemp(join(tmpdir(), 'deskpulse-gw-pauses-'));
    for (const file of EARLIER_MIGRATIONS) {
      await cp(join(MIGRATIONS_DIR, file), join(before, file));
    }
    // The previous gateway saved a pause, then this version's migrations ran.
    await runMigrations(pool, { ...options, dir: before }, log);
    await pool.query('INSERT INTO settings (id, value) VALUES (true, $1)', [
      JSON.stringify(PAUSED),
    ]);
    await runMigrations(pool, { ...options, dir: MIGRATIONS_DIR }, log);
  }, STARTUP_TIMEOUT_MS);

  afterAll(async () => {
    if (before !== undefined) {
      await rm(before, { recursive: true, force: true });
    }
    await pool?.end();
    await postgres?.stop();
  }, STARTUP_TIMEOUT_MS);

  describe('upgrade', () => {
    it('opens a pause for one saved before it', async () => {
      expect(await pauses()).toEqual([{ fromMs: expect.any(Number), toMs: null }]);
    });

    it('lets the previous gateway version start and keep recording on the new schema', async () => {
      if (before === undefined) {
        throw new Error('no earlier migrations');
      }
      await runMigrations(db(), { ...options, dir: before }, log);

      // The previous version writes settings with the same statement.
      await store().write(DEFAULT_SETTINGS);

      expect(await pauses()).toEqual([{ fromMs: expect.any(Number), toMs: expect.any(Number) }]);
    });
  });

  describe('after it', () => {
    beforeEach(async () => {
      await store().write(DEFAULT_SETTINGS);
      await db().query('DELETE FROM tracking_pauses');
    });

    it('records a pause and its end, and nothing for a save that changes neither', async () => {
      await store().write(DEFAULT_SETTINGS);
      expect(await pauses()).toEqual([]);

      await store().write(PAUSED);
      const [open] = await pauses();
      await store().write({ ...PAUSED, theme: 'dark' });
      await store().writeLayout('time', { version: 1, widgets: [] });
      expect(await pauses()).toEqual([open]);

      await store().write(DEFAULT_SETTINGS);
      await store().write(DEFAULT_SETTINGS);
      expect(await pauses()).toEqual([{ fromMs: open?.fromMs, toMs: expect.any(Number) }]);
    });

    it('covers both times when the clock moved back during a pause', async () => {
      await store().write(PAUSED);
      await db().query(`UPDATE tracking_pauses SET paused_at = paused_at + interval '1 hour'`);
      const [open] = await pauses();

      await store().write(DEFAULT_SETTINGS);

      const [closed] = await pauses();
      expect(closed?.toMs).toBe(open?.fromMs);
      expect((closed?.toMs ?? 0) - (closed?.fromMs ?? 0)).toBeGreaterThan(HALF_HOUR_MS);
    });

    it('ends the pause when the settings row is deleted', async () => {
      await store().write(PAUSED);

      await db().query('DELETE FROM settings');

      expect(await pauses()).toEqual([{ fromMs: expect.any(Number), toMs: expect.any(Number) }]);
    });

    it('forgets old pauses, and merges the two oldest beyond the count', async () => {
      await db().query(
        `INSERT INTO tracking_pauses (paused_at, resumed_at)
         SELECT now() - interval '500 days', now() - interval '500 days'
         UNION ALL
         SELECT now() - interval '10 days' + n * interval '1 minute',
                now() - interval '10 days' + n * interval '1 minute'
         FROM generate_series(1, $1::int) AS n`,
        [MAX_PAUSES],
      );
      const firstKept = (
        await db().query<{ paused_at: Date }>(
          'SELECT paused_at FROM tracking_pauses ORDER BY id OFFSET 1 LIMIT 1',
        )
      ).rows[0]?.paused_at.getTime();

      await store().write(PAUSED);

      const kept = await pauses();
      expect(kept).toHaveLength(MAX_PAUSES);
      expect(Math.min(...kept.map((pause) => pause.fromMs))).toBe(firstKept);
    });

    it('fails the ingest read when the pauses cannot be read', async () => {
      await db().query('ALTER TABLE tracking_pauses RENAME TO tracking_pauses_away');
      try {
        await expect(store().readIngestSettings()).rejects.toThrow();
      } finally {
        await db().query('ALTER TABLE tracking_pauses_away RENAME TO tracking_pauses');
      }
    });

    /** The pause and resume both happen here, and the agent gets through only afterwards. */
    it('drops a late batch’s samples from a pause, and keeps those around it', async () => {
      await store().write(PAUSED);
      const during = Date.now();
      await store().write(DEFAULT_SETTINGS);
      const [pause] = await pauses();
      const sample = (ms: number): Sample => ({
        ...batterySample,
        ts: new Date(ms).toISOString(),
      });
      const kept = [
        sample((pause?.fromMs ?? 0) - AROUND_MS),
        sample((pause?.toMs ?? 0) + AROUND_MS),
      ];
      const batch: IngestBatch = {
        agentVersion: '0.1.0',
        samples: [...kept, sample(during)],
      };
      const calls: RecordedCall[] = [];
      const harness = await routeHarness(
        handlers,
        {
          'battery POST /samples': { accepted: 2, duplicates: 0, alerts: [] },
          'focus POST /route': { deliver: [], queued: 0, rateLimited: 0, summary: null },
          'focus GET /state': { active: false },
          'focus GET /profiles': { items: [] },
          'focus GET /known-apps': { items: [] },
        },
        store(),
      );

      const response = await harness.app.inject({
        method: 'POST',
        url: '/v1/ingest',
        headers: agentHeaders,
        payload: batch,
      });
      calls.push(...harness.calls);
      await harness.app.close();

      expect(response.statusCode).toBe(STATUS.OK);
      expect(calls).toContainEqual({ key: 'battery POST /samples', body: { samples: kept } });
    });

    /** A paused agent sends empty batches, so these are what reach the gateway during focus. */
    it.each([
      [
        'the settings row is invalid',
        `UPDATE settings SET value = jsonb_set(value, '{systemApps}', '3')`,
        'SELECT 1',
      ],
      [
        'the settings cannot be read',
        'ALTER TABLE settings RENAME TO settings_away',
        'ALTER TABLE settings_away RENAME TO settings',
      ],
      [
        'the pauses cannot be read',
        'ALTER TABLE tracking_pauses RENAME TO tracking_pauses_away',
        'ALTER TABLE tracking_pauses_away RENAME TO tracking_pauses',
      ],
    ])('leaves the mutes as they are when %s', async (_case, breaking, mending) => {
      const harness = await routeHarness(
        handlers,
        {
          'focus POST /route': { deliver: [], queued: 0, rateLimited: 0 },
          'focus GET /state': focusActiveFixture,
          'focus GET /profiles': { items: [profileFixture] },
          'focus GET /known-apps': { items: [] },
        },
        store(),
      );
      await db().query(breaking);
      try {
        const response = await harness.app.inject({
          method: 'POST',
          url: '/v1/ingest',
          headers: agentHeaders,
          payload: { agentVersion: '0.1.0', samples: [] },
        });

        expect(response.statusCode).toBe(STATUS.OK);
        expect(response.json()).not.toHaveProperty('mute');
        expect(response.json()).toMatchObject({ degraded: [] });
      } finally {
        await db().query(mending);
        await harness.app.close();
      }
    });
  });
});
