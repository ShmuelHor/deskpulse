import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPool } from '@deskpulse/service-kit/database';
import { runMigrations } from '@deskpulse/service-kit/migrations';
import type { Alert } from '@deskpulse/shared/alerts';
import { LIMITS } from '@deskpulse/shared/limits';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  type DisposablePostgres,
  dockerAvailable,
  startPostgres,
} from '../../../../tests/security/lib/disposable-postgres.js';
import { createPgStore } from '../../src/adapters/pg-store.js';
import { MIGRATIONS_DIR } from '../../src/service.js';
import { extendFocus, startFocus } from '../../src/use-cases/focus-sessions.js';
import { listQueue, readLastSummary, readSummary } from '../../src/use-cases/focus-summaries.js';
import { routeIncoming } from '../../src/use-cases/route-alerts.js';
import type { FocusStore } from '../../src/use-cases/store.js';

const STARTUP_TIMEOUT_MS = 240_000;
const TEST_TIMEOUT_MS = 60_000;
const MINUTE_MS = 60_000;
const FOCUS_MINUTES = 30;
const RACES = 10;
const ZONE = 'Asia/Jerusalem';
const NOW = new Date('2026-11-08T10:00:00.000Z');
const BEFORE_THIS = [
  '1762588800000_create-tables.sql',
  '1762588800001_seed-default-profile.sql',
  '1762588800002_drop-goal-breach-alert-type.sql',
  '1762588800003_one-alert-rule.sql',
];
const OLD_SESSION = '00000000-0000-4000-8000-000000000001';
const OPEN_SESSION = '00000000-0000-4000-8000-000000000002';

const OLD_START_MINUTE = -120;
const OLD_END_MINUTE = -90;
/** Minutes after `NOW` for the previous version's session, and for reading after it. */
const OLD_STOP = 1;
const OLD_RESTART = 2;
const OLD_RESTOP = 3;
const AFTER_OLD = 4;
const LISTED_AT = 10;
const LATER_READ = 100;
const CLAMP_AT = 150;
/** Each race gets its own stretch of time, clear of the sessions before it. */
const RACE_FROM = 200;
const RACE_GAP = 100;

const later = (minutes: number): Date => new Date(NOW.getTime() + minutes * MINUTE_MS);
const thermal = (alertKey: string): Alert => ({
  alertKey,
  type: 'thermal',
  ts: NOW.toISOString(),
  params: { celsius: 95 },
});

/** The statements the previous version runs, as its adapter wrote them. */
const OLD_START = `INSERT INTO focus_sessions (profile_id, started_at, ends_at, muted_apps)
  SELECT id, $1, $2, '{}' FROM profiles LIMIT 1 RETURNING id`;
const OLD_ENQUEUE = `INSERT INTO queued_alerts (alert_key, type, ts, params, queued_at)
  VALUES ($1, 'thermal', $2, '{}', $2)`;
const OLD_DRAIN = 'DELETE FROM queued_alerts RETURNING alert_key';
const OLD_END = 'UPDATE focus_sessions SET ended_at = $1 WHERE ended_at IS NULL';

const available = await dockerAvailable();

/** The upgrade of a live focus schema, on a throwaway Postgres container removed afterwards. */
describe.skipIf(!available)('held alerts kept per session', () => {
  let postgres: DisposablePostgres | undefined;
  let pool: ReturnType<typeof createPool> | undefined;
  let oldMigrations: string | undefined;
  const log = pino({ level: 'silent' });

  const database = (): ReturnType<typeof createPool> => {
    if (pool === undefined) {
      throw new Error('The database did not start');
    }
    return pool;
  };
  const store = (): FocusStore => createPgStore(database());
  const migrate = (dir: string): Promise<string[]> =>
    runMigrations(database(), { dir, schema: 'focus' }, log);

  beforeAll(async () => {
    postgres = await startPostgres();
    pool = createPool(
      {
        host: postgres.host,
        port: postgres.port,
        database: 'postgres',
        user: 'focus',
        password: postgres.passwords.focus,
        schema: 'focus',
      },
      'focus-migration-test',
    );
    oldMigrations = await mkdtemp(join(tmpdir(), 'deskpulse-focus-migrations-'));
    for (const file of BEFORE_THIS) {
      await cp(join(MIGRATIONS_DIR, file), join(oldMigrations, file));
    }
    await migrate(oldMigrations);
    await pool.query(
      `INSERT INTO focus_sessions (id, profile_id, started_at, ends_at, ended_at, muted_apps)
       SELECT $1, id, $2, $3, $3, '{}' FROM profiles LIMIT 1`,
      [OLD_SESSION, later(OLD_START_MINUTE), later(OLD_END_MINUTE)],
    );
    await pool.query(
      `INSERT INTO focus_sessions (id, profile_id, started_at, ends_at, muted_apps)
       SELECT $1, id, $2, $3, '{}' FROM profiles LIMIT 1`,
      [OPEN_SESSION, NOW, later(FOCUS_MINUTES)],
    );
    await pool.query(OLD_ENQUEUE, ['carried', NOW]);
    await migrate(MIGRATIONS_DIR);
  }, STARTUP_TIMEOUT_MS);

  afterAll(async () => {
    await pool?.end();
    if (oldMigrations !== undefined) {
      await rm(oldMigrations, { recursive: true, force: true });
    }
    await postgres?.stop();
  }, STARTUP_TIMEOUT_MS);

  it('reads an old session as not recorded and carries the open queue over', async () => {
    const old = await readSummary(store(), OLD_SESSION, NOW, ZONE);
    const open = await readSummary(store(), OPEN_SESSION, later(FOCUS_MINUTES), ZONE);

    expect(old).toMatchObject({ heldAlerts: null, heldAlertsTotal: null, endReason: 'completed' });
    expect(open).toMatchObject({ heldAlertsTotal: 1, longestThisWeek: true });
    expect(open.heldAlerts?.map((held) => held.alert.alertKey)).toEqual(['carried']);
  });

  it('keeps the previous version working on the migrated schema', async () => {
    const old = oldMigrations ?? '';
    await expect(migrate(old)).resolves.toEqual([]);

    await database().query(OLD_END, [later(OLD_STOP)]);
    const { rows } = await database().query(OLD_START, [later(OLD_RESTART), later(OLD_RESTOP)]);
    await database().query(OLD_ENQUEUE, ['old', later(OLD_RESTART)]);
    const drained = await database().query(OLD_DRAIN);
    await database().query(OLD_END, [later(OLD_RESTOP)]);

    expect(drained.rows.map((row) => row.alert_key)).toContain('old');
    const summary = await readSummary(store(), String(rows[0]?.id), later(AFTER_OLD), ZONE);
    expect(summary).toMatchObject({ heldAlerts: null, endReason: 'completed' });
    // The open session the old version closed had its alerts drained by it, not by us.
    const carried = await readSummary(store(), OPEN_SESSION, later(AFTER_OLD), ZONE);
    expect(carried).toMatchObject({ heldAlerts: null, endReason: 'stopped' });
  });

  it(
    'lists the newest alerts, counts all of them and keeps them with the session',
    async () => {
      const started = await startFocus(store(), { minutes: FOCUS_MINUTES }, later(LISTED_AT), ZONE);
      const alerts = Array.from({ length: LIMITS.listSize }, (_, i) => thermal(`k${i}`));
      await routeIncoming(store(), { alerts }, later(LISTED_AT + 1));
      await routeIncoming(store(), { alerts: [thermal('newest')] }, later(LISTED_AT + 2));
      expect(await listQueue(store())).toHaveLength(LIMITS.listSize);
      await routeIncoming(store(), { alerts: [] }, later(LISTED_AT + FOCUS_MINUTES));

      const summary = await readLastSummary(store(), later(LATER_READ), ZONE);

      expect(summary?.sessionId).toBe(started.state.active && started.state.sessionId);
      expect(summary?.heldAlertsTotal).toBe(LIMITS.listSize + 1);
      expect(summary?.heldAlerts?.at(0)?.alert.alertKey).toBe('k1');
      expect(summary?.heldAlerts?.at(-1)?.alert.alertKey).toBe('newest');
      expect(await listQueue(store())).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'stops counting at the total the contract allows, and keeps an unrecorded one unrecorded',
    async () => {
      const started = await startFocus(store(), { minutes: FOCUS_MINUTES }, later(CLAMP_AT), ZONE);
      const id = (started.state.active ? started.state.sessionId : undefined) ?? '';
      const count = async (): Promise<unknown> => {
        const { rows } = await database().query(
          'SELECT held_total FROM focus_sessions WHERE id = $1',
          [id],
        );
        return rows[0]?.held_total;
      };
      const setCount = (value: number | null): Promise<unknown> =>
        database().query('UPDATE focus_sessions SET held_total = $1 WHERE id = $2', [value, id]);

      await setCount(LIMITS.heldAlertsTotal - 1);
      await routeIncoming(store(), { alerts: [thermal('a'), thermal('b')] }, later(CLAMP_AT + 1));
      expect(await count()).toBe(LIMITS.heldAlertsTotal);

      await setCount(null);
      await routeIncoming(store(), { alerts: [thermal('c')] }, later(CLAMP_AT + 1));
      expect(await count()).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  /** One extension sent just before the end, against the ingest that closes the session. */
  async function raceEnd(race: number): Promise<void> {
    const startAt = RACE_FROM + race * RACE_GAP;
    const endAt = startAt + FOCUS_MINUTES;
    const extensionWaits = race % 2 === 0;
    const started = await startFocus(store(), { minutes: FOCUS_MINUTES }, later(startAt), ZONE);
    const id = (started.state.active ? started.state.sessionId : undefined) ?? '';
    await routeIncoming(store(), { alerts: [thermal(`held-${race}`)] }, later(startAt + 1));

    // The clock is read under the lock, so a wait past the end is seen.
    let clockMs = later(endAt - 1).getTime();
    const extension = extendFocus(store(), FOCUS_MINUTES, () => new Date(clockMs));
    if (extensionWaits) {
      clockMs = later(endAt).getTime();
    }
    const [state, routed] = await Promise.all([
      extension,
      routeIncoming(store(), { alerts: [thermal(`end-${race}`)] }, later(endAt)),
    ]);

    const summary = await readSummary(store(), id, later(endAt + FOCUS_MINUTES), ZONE);
    const listed = summary.heldAlerts?.map((held) => held.alert.alertKey) ?? [];
    expect(state.active && extensionWaits).toBe(false);
    // Either it was extended and held the new alert, or it ended and the alert went out.
    expect(listed).toContain(`held-${race}`);
    expect(listed.includes(`end-${race}`)).toBe(state.active);
    expect(routed.deliver).toHaveLength(state.active ? 0 : 1);
    expect(summary.endedAt).toBe(later(state.active ? endAt + FOCUS_MINUTES : endAt).toISOString());
  }

  it(
    'never revives a session or loses an alert when an extension races its end',
    async () => {
      for (let race = 0; race < RACES; race += 1) {
        await raceEnd(race);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
