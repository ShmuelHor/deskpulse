import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type pg from 'pg';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  type DisposablePostgres,
  dockerAvailable,
  type ServiceRole,
  startPostgres,
} from '../../../tests/security/lib/disposable-postgres.js';
import { createPool } from '../src/database.js';
import { runMigrations } from '../src/migrations.js';

const STARTUP_TIMEOUT_MS = 240_000;
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** node-pg-migrate's own database-wide advisory lock key, which `runMigrations` must not wait on. */
const LIBRARY_LOCK_KEY = '7241865325823964';
const NEW_MIGRATION = '1900000000000_after-upgrade';

/**
 * The names node-pg-migrate 7.6.1 recorded on installs that ran it. A frozen
 * record of the past: later migrations are not added here.
 */
const LEDGER_FROM_V7: Readonly<Record<ServiceRole, readonly string[]>> = {
  sessions: [
    '1762588800000_create-tables',
    '1762588800001_seed-default-rules',
    '1762588800002_create-sample-watermark',
    '1762588800003_drop-categories',
    '1762588800004_drop-window-titles',
  ],
  reports: ['1762588800000_create-tables', '1762588800001_drop-categories'],
  battery: ['1762761600000_create-tables'],
  system: ['1762675200000_create-tables'],
  focus: [
    '1762588800000_create-tables',
    '1762588800001_seed-default-profile',
    '1762588800002_drop-goal-breach-alert-type',
    '1762588800003_one-alert-rule',
  ],
  gateway: [
    '1762588800000_create-settings',
    '1762588800001_drop-store-titles-setting',
    '1762588800002_add-palette-setting',
    '1762588800003_add-tracking-paused-setting',
  ],
};

interface LedgerRow {
  readonly id: number;
  readonly name: string;
  readonly run_on: Date;
}

const log = pino({ level: 'silent' });
const available = await dockerAvailable();

function migrationsDir(role: ServiceRole): string {
  const workspace = role === 'gateway' ? 'apps/gateway' : `services/${role}`;
  return join(REPO_ROOT, workspace, 'migrations');
}

/** Leaves the schema as 7.6.1 did: the objects, and its ledger table with one row per migration. */
async function migrateAsV7(pool: pg.Pool, role: ServiceRole): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("SELECT set_config('search_path', $1, false)", [role]);
    await client.query(
      'CREATE TABLE pgmigrations (id SERIAL PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp NOT NULL)',
    );
    for (const name of LEDGER_FROM_V7[role]) {
      const file = await readFile(join(migrationsDir(role), `${name}.sql`), 'utf8');
      await client.query(file.split('-- Down Migration')[0] ?? '');
      await client.query('INSERT INTO pgmigrations (name, run_on) VALUES ($1, NOW())', [name]);
    }
  } finally {
    client.release();
  }
}

async function ledger(pool: pg.Pool): Promise<LedgerRow[]> {
  const result = await pool.query<LedgerRow>(
    'SELECT id, name, run_on FROM pgmigrations ORDER BY run_on, id',
  );
  return result.rows;
}

/**
 * The upgrade of a live install from node-pg-migrate 7 to 9. Runs on a throwaway Postgres
 * container that is removed afterwards.
 */
describe.skipIf(!available)('runMigrations on a database migrated by node-pg-migrate 7', () => {
  let postgres: DisposablePostgres | undefined;
  let scratch: string | undefined;

  beforeAll(async () => {
    postgres = await startPostgres();
    scratch = await mkdtemp(join(tmpdir(), 'deskpulse-migrations-'));
  }, STARTUP_TIMEOUT_MS);

  afterAll(async () => {
    if (scratch !== undefined) {
      await rm(scratch, { recursive: true, force: true });
    }
    await postgres?.stop();
  }, STARTUP_TIMEOUT_MS);

  it.each(Object.keys(LEDGER_FROM_V7) as ServiceRole[])(
    'keeps the %s ledger and applies only newer migrations',
    async (role) => {
      if (postgres === undefined || scratch === undefined) {
        throw new Error('The database did not start');
      }
      const pool = createPool(
        {
          host: postgres.host,
          port: postgres.port,
          database: 'postgres',
          user: role,
          schema: role,
          password: postgres.passwords[role],
        },
        `migrations-ledger-${role}`,
      );
      const holder = await pool.connect();
      try {
        await migrateAsV7(pool, role);
        const before = await ledger(pool);
        const files = await readdir(migrationsDir(role));
        const shipped = files
          .filter((file) => file.endsWith('.sql'))
          .map((file) => basename(file, '.sql'));
        const newer = shipped.filter((name) => !LEDGER_FROM_V7[role].includes(name)).sort();

        const upgraded = await runMigrations(pool, { dir: migrationsDir(role), schema: role }, log);

        expect(upgraded).toEqual(newer);
        expect((await ledger(pool)).slice(0, before.length)).toEqual(before);

        const dir = join(scratch, role);
        await cp(migrationsDir(role), dir, { recursive: true });
        await writeFile(
          join(dir, `${NEW_MIGRATION}.sql`),
          '-- Up Migration\nCREATE TABLE after_upgrade (id int);\n',
        );
        // Our per-schema lock replaces the library's: a held library key must not block a run.
        await holder.query('SELECT pg_advisory_lock($1::bigint)', [LIBRARY_LOCK_KEY]);

        const applied = await runMigrations(pool, { dir, schema: role }, log);

        expect(applied).toEqual([NEW_MIGRATION]);
        expect((await ledger(pool)).map((row) => row.name)).toEqual([
          ...shipped.sort(),
          NEW_MIGRATION,
        ]);
      } finally {
        // Destroyed rather than pooled, so the session lock goes with it.
        holder.release(true);
        await pool.end();
      }
    },
  );
});
