import { DEFAULT_ALERT_SENSITIVITY, type Settings } from '@deskpulse/shared/settings';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type DisposablePostgres,
  dockerAvailable,
  startPostgres,
} from '../../../../tests/security/lib/disposable-postgres.js';
import { connectDatabase, type GatewayDatabase } from '../../src/core/database.js';
import { createSettingsStore, DEFAULT_SETTINGS } from '../../src/core/settings-store.js';

const STARTUP_TIMEOUT_MS = 240_000;
const available = await dockerAvailable();

const CHANGED: Settings = {
  language: 'en',
  theme: 'dark',
  palette: 'navy',
  trackingPaused: true,
  privacy: { excludedApps: ['keepassxc'] },
  thresholds: { memory: 15, cpu: 50, io: 35 },
  systemApps: ['org.gnome.Settings'],
  quietHours: { enabled: true, start: '22:00', end: '07:00' },
};

/** Against the repo's own Postgres image and init script, as the gateway's least-privilege role. */
describe.skipIf(!available)('createSettingsStore', () => {
  let postgres: DisposablePostgres | undefined;
  let database: GatewayDatabase | undefined;

  beforeAll(async () => {
    postgres = await startPostgres();
    database = await connectDatabase(
      {
        host: postgres.host,
        port: postgres.port,
        database: 'postgres',
        user: 'gateway',
        schema: 'gateway',
        password: postgres.passwords.gateway,
      },
      pino({ level: 'silent' }),
    );
  }, STARTUP_TIMEOUT_MS);

  afterAll(async () => {
    try {
      await database?.close();
    } finally {
      await postgres?.stop();
    }
  }, STARTUP_TIMEOUT_MS);

  function store(): ReturnType<typeof createSettingsStore> {
    if (database === undefined) {
      throw new Error('the database did not start');
    }
    return createSettingsStore(database.pool);
  }

  it('reads the defaults before anything was saved', async () => {
    expect(await store().read()).toEqual(DEFAULT_SETTINGS);
  });

  it('stores the settings and replaces them on the next write', async () => {
    const settings = store();

    expect(await settings.write(CHANGED)).toEqual(CHANGED);
    expect(await settings.write(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(await settings.read()).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the alert sensitivity outside the value the previous gateway parses', async () => {
    const settings = store();
    const alertSensitivity = { ...DEFAULT_ALERT_SENSITIVITY, memory: 'low' as const };

    expect(await settings.write({ ...CHANGED, alertSensitivity })).toEqual({
      ...CHANGED,
      alertSensitivity,
    });
    const row = await database?.pool.query(
      "SELECT value ? 'alertSensitivity' AS in_value FROM settings",
    );
    expect(row?.rows).toEqual([{ in_value: false }]);

    expect((await settings.readIngestSettings()).alertSensitivity).toEqual(alertSensitivity);

    // An older web tab sends none, and nothing is lost.
    expect(await settings.write(CHANGED)).toEqual({ ...CHANGED, alertSensitivity });
    await settings.write({ ...DEFAULT_SETTINGS, alertSensitivity: DEFAULT_ALERT_SENSITIVITY });
    expect((await settings.read()).alertSensitivity).toEqual(DEFAULT_ALERT_SENSITIVITY);
    await database?.pool.query('UPDATE settings SET alert_sensitivity = NULL');
  });

  it('refuses a value that does not match the schema, so nothing bad is stored', async () => {
    // @ts-expect-error an invalid theme, on purpose
    const attempt = store().write({ ...CHANGED, theme: 'neon' });

    await expect(attempt).rejects.toThrow();
    expect(await store().read()).toEqual(DEFAULT_SETTINGS);
  });

  it('still reads what ingest needs when another part of the row is invalid', async () => {
    const settings = store();
    await settings.write(CHANGED);
    await database?.pool.query(
      `UPDATE settings SET value = value || '{"layouts":{"time":{"version":99}}}'::jsonb`,
    );

    await expect(settings.read()).rejects.toThrow();
    expect(await settings.readIngestSettings()).toEqual({
      trackingPaused: true,
      privacy: CHANGED.privacy,
      thresholds: CHANGED.thresholds,
      systemApps: CHANGED.systemApps,
      pauses: expect.any(Array),
    });
    await database?.pool.query(`UPDATE settings SET value = value - 'layouts'`);
    await settings.write(DEFAULT_SETTINGS);
  });

  it('fails the ingest read when one of the settings ingest needs is invalid', async () => {
    const settings = store();
    await settings.write(CHANGED);
    await database?.pool.query(
      `UPDATE settings SET value = value || '{"trackingPaused":"yes"}'::jsonb`,
    );

    await expect(settings.readIngestSettings()).rejects.toThrow();
    await database?.pool.query(
      `UPDATE settings SET value = value || '{"trackingPaused":false}'::jsonb`,
    );
    await settings.write(DEFAULT_SETTINGS);
  });

  it('has no layout for a page until one is saved', async () => {
    expect(await store().readLayout('time')).toBeNull();
  });

  it('keeps a layout per page and replaces it on the next write', async () => {
    const settings = store();
    const first = { version: 1 as const, widgets: [{ id: 'cpu', w: 1, h: 1 }] };
    const second = { version: 1 as const, widgets: [{ id: 'memory', w: 2, h: 2 }] };

    await settings.writeLayout('control', first);
    await settings.writeLayout('control', second);
    await settings.writeLayout('time', first);

    expect(await settings.readLayout('control')).toEqual(second);
    expect(await settings.readLayout('time')).toEqual(first);
  });

  it('forgets a layout on delete, and deleting twice is harmless', async () => {
    const settings = store();
    await settings.writeLayout('focus', { version: 1, widgets: [] });

    await settings.deleteLayout('focus');
    await settings.deleteLayout('focus');

    expect(await settings.readLayout('focus')).toBeNull();
  });

  it('keeps the layouts when the settings are replaced, and the settings when a layout changes', async () => {
    const settings = store();
    const layout = { version: 1 as const, widgets: [{ id: 'cpu', w: 1, h: 1 }] };
    await settings.write(CHANGED);

    await settings.writeLayout('control', layout);
    await settings.write(DEFAULT_SETTINGS);

    expect(await settings.readLayout('control')).toEqual(layout);
    expect(await settings.read()).toEqual(DEFAULT_SETTINGS);

    await settings.deleteLayout('control');

    expect(await settings.read()).toEqual(DEFAULT_SETTINGS);
  });

  it('never returns layouts as part of the settings', async () => {
    const settings = store();
    await settings.writeLayout('time', { version: 1, widgets: [] });

    expect(Object.keys(await settings.read())).not.toContain('layouts');
  });
});
