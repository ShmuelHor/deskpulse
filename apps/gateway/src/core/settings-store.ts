import { createQueryBuilder } from '@deskpulse/service-kit/sql';
import { StoredLayout } from '@deskpulse/shared/layouts/layout';
import { LayoutPage } from '@deskpulse/shared/layouts/widget-catalog';
import { AlertSensitivity, DEFAULT_PALETTE, Settings } from '@deskpulse/shared/settings';
import type { FastifyBaseLogger } from 'fastify';
import { type ColumnType, sql } from 'kysely';
import type { Pool } from 'pg';
import { z } from 'zod';

import type { Pause } from './pauses.js';

/** SPEC §4.1 load thresholds: `some avg10` percent that opens a memory, cpu or io incident. */
const DEFAULT_THRESHOLDS = { memory: 10, cpu: 40, io: 30 };

/**
 * What a fresh install runs with, before the user changes anything. Hebrew is
 * the default language (CLAUDE.md).
 */
export const DEFAULT_SETTINGS: Settings = {
  language: 'he',
  theme: 'system',
  palette: DEFAULT_PALETTE,
  trackingPaused: false,
  privacy: { excludedApps: [] },
  thresholds: DEFAULT_THRESHOLDS,
  systemApps: [],
  quietHours: { enabled: false },
};

/** The settings ingest and the known-apps report depend on. */
const IngestChoices = z.object(
  Settings.pick({ trackingPaused: true, privacy: true, thresholds: true, systemApps: true }).shape,
);
/** The migration keeps no more than this many, merging the oldest. */
const MAX_PAUSES = 1_000;
const PauseRows = z
  .array(z.object({ paused_at: z.date(), resumed_at: z.date().nullable() }))
  .max(MAX_PAUSES);
/** An invalid value must not stop the batches: the stored thresholds apply instead. */
const IngestSensitivity = z.object({
  alert_sensitivity: AlertSensitivity.nullable().optional().catch(null),
});
export type IngestSettings = z.infer<typeof IngestChoices> & {
  /** Absent while the user chose no level. */
  readonly alertSensitivity?: AlertSensitivity | undefined;
  /** Every recorded pause, the open one included. */
  readonly pauses: readonly Pause[];
};

/** `gateway.settings`, the only data the gateway owns (SPEC §5 gateway). */
export interface SettingsStore {
  /** The stored settings, or the defaults when none were saved yet. */
  read(): Promise<Settings>;
  /**
   * Only what ingest depends on, so an invalid value elsewhere in the row (a page layout, say)
   * does not stop the agent's batches. The defaults when none were saved yet. Rejects too when
   * the recorded pauses cannot be read.
   */
  readIngestSettings(): Promise<IngestSettings>;
  /** Replaces all settings and returns what is now stored. */
  write(settings: Settings): Promise<Settings>;
  /**
   * The saved layout of a page exactly as stored (widgets not yet vetted), or `null` when the
   * user never arranged it.
   */
  readLayout(page: LayoutPage): Promise<StoredLayout | null>;
  /** Replaces a page's layout. */
  writeLayout(page: LayoutPage, layout: StoredLayout): Promise<void>;
  /** Forgets a page's layout, so it falls back to the default. A page with none is fine. */
  deleteLayout(page: LayoutPage): Promise<void>;
}

/** `jsonb` written as serialized JSON text; read back as the parsed value. */
type Json = ColumnType<unknown, string, string>;

interface GatewayTables {
  settings: {
    id: boolean;
    value: Json;
    /** Kept out of `value`, so the previous gateway can still read the row. */
    alert_sensitivity: ColumnType<unknown, string | undefined, string>;
  };
  /** Written by a trigger on `settings` alone. */
  tracking_pauses: { paused_at: Date; resumed_at: Date | null };
}

/**
 * What the settings row holds: the public settings plus `layouts`, one entry per page. Layouts
 * stay out of the public `Settings` schema, so `PUT /v1/settings` can neither send nor erase them.
 */
const StoredSettings = Settings.omit({ alertSensitivity: true }).extend({
  layouts: z.partialRecord(LayoutPage, StoredLayout).optional(),
});

const SettingsRow = z.object({
  value: StoredSettings,
  alert_sensitivity: AlertSensitivity.nullable(),
});

/**
 * The settings in the gateway's own schema. A value that no longer matches
 * the shared schema fails the read rather than reaching a caller as typed data.
 * Page layouts live in the same row under `layouts`, one key per page (SPEC §5 gateway).
 */
export function createSettingsStore(pool: Pool): SettingsStore {
  const db = createQueryBuilder<GatewayTables>(pool);
  const readRow = (): Promise<{ value: unknown; alert_sensitivity: unknown } | undefined> =>
    db
      .selectFrom('settings')
      .select(['value', 'alert_sensitivity'])
      .where('id', '=', true)
      .executeTakeFirst();
  const readStored = async (): Promise<z.infer<typeof StoredSettings> | undefined> => {
    const row = await readRow();
    return row === undefined ? undefined : StoredSettings.parse(row.value);
  };
  const read = async (): Promise<Settings> => {
    const row = await readRow();
    if (row === undefined) {
      return DEFAULT_SETTINGS;
    }
    const { value, alert_sensitivity: alertSensitivity } = SettingsRow.parse(row);
    const { layouts: _layouts, ...settings } = value;
    return alertSensitivity === null ? settings : { ...settings, alertSensitivity };
  };
  return {
    read,
    async readIngestSettings(): Promise<IngestSettings> {
      const row = await readRow();
      const choices = IngestChoices.parse(row === undefined ? DEFAULT_SETTINGS : row.value);
      // After the settings, so a pause saved in between is already covered.
      const rows = PauseRows.parse(
        await db.selectFrom('tracking_pauses').select(['paused_at', 'resumed_at']).execute(),
      );
      const pauses = rows.map(({ paused_at, resumed_at }) => ({
        fromMs: paused_at.getTime(),
        toMs: resumed_at?.getTime() ?? null,
      }));
      const sensitivity = IngestSensitivity.parse(row ?? {}).alert_sensitivity;
      return {
        ...choices,
        pauses,
        ...(sensitivity ? { alertSensitivity: sensitivity } : {}),
      };
    },
    async write(settings): Promise<Settings> {
      const { alertSensitivity, ...rest } = Settings.parse(settings);
      const value = JSON.stringify(rest);
      // Left out by an older web tab: what is stored then stays.
      const sensitivity =
        alertSensitivity === undefined
          ? {}
          : { alert_sensitivity: JSON.stringify(alertSensitivity) };
      // The saved layouts are carried over from the existing row, in the same statement.
      await db
        .insertInto('settings')
        .values({ id: true, value, ...sensitivity })
        .onConflict((conflict) =>
          conflict.column('id').doUpdateSet({
            ...sensitivity,
            value: sql`${value}::jsonb || CASE WHEN settings.value ? 'layouts'
              THEN jsonb_build_object('layouts', settings.value -> 'layouts') ELSE '{}'::jsonb END`,
          }),
        )
        .execute();
      return read();
    },
    async readLayout(page): Promise<StoredLayout | null> {
      return (await readStored())?.layouts?.[page] ?? null;
    },
    async writeLayout(page, layout): Promise<void> {
      const layouts = JSON.stringify({ [page]: StoredLayout.parse(layout) });
      const fresh = JSON.stringify({ ...DEFAULT_SETTINGS, layouts: JSON.parse(layouts) });
      await db
        .insertInto('settings')
        .values({ id: true, value: fresh })
        .onConflict((conflict) =>
          conflict.column('id').doUpdateSet({
            value: sql`jsonb_set(settings.value, '{layouts}',
              coalesce(settings.value -> 'layouts', '{}'::jsonb) || ${layouts}::jsonb)`,
          }),
        )
        .execute();
    },
    async deleteLayout(page): Promise<void> {
      await db
        .updateTable('settings')
        .set({ value: sql`value #- ARRAY['layouts', ${page}]` })
        .where('id', '=', true)
        .execute();
    },
  };
}

/**
 * What ingest depends on, or `undefined` when it cannot be read; the failure is
 * logged. A default would be wrong for the tracking pause and the excluded apps:
 * "unreadable" must never look like "not paused" (SPEC §4.4).
 */
export async function readIngestSettingsIfReadable(
  store: SettingsStore,
  log: FastifyBaseLogger,
): Promise<IngestSettings | undefined> {
  try {
    return await store.readIngestSettings();
  } catch (error: unknown) {
    log.warn({ err: error }, 'settings unreadable');
    return undefined;
  }
}

/**
 * The settings, or the defaults when they cannot be read. For callers that
 * must not fail because of a settings problem, such as a focus start.
 */
export async function readSettingsOrDefaults(
  store: SettingsStore,
  log: FastifyBaseLogger,
): Promise<Settings> {
  try {
    return await store.read();
  } catch (error: unknown) {
    log.warn({ err: error }, 'settings unreadable; used the defaults');
    return DEFAULT_SETTINGS;
  }
}
