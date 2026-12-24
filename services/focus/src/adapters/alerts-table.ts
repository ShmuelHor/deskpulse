import { parseRows, pgArray, toPgText, unnest } from '@deskpulse/service-kit/sql';
import { type Alert, AlertParams, AlertType, QueuedAlert } from '@deskpulse/shared/alerts';
import { LIMITS } from '@deskpulse/shared/limits';
import { type Kysely, sql } from 'kysely';
import { z } from 'zod';

import type { FocusDatabase } from './database.js';

type Db = Kysely<FocusDatabase>;

const AcceptedRow = z.object({ alert_key: z.string(), accepted_at: z.date() });
const HeldRow = z.object({
  alert_key: z.string(),
  type: AlertType,
  ts: z.date(),
  params: AlertParams,
  queued_at: z.date(),
});
type HeldRow = z.infer<typeof HeldRow>;

const HELD_COLUMNS = ['alert_key', 'type', 'ts', 'params', 'queued_at'] as const;

function toQueuedAlert(row: HeldRow): QueuedAlert {
  return QueuedAlert.parse({
    alert: {
      alertKey: row.alert_key,
      type: row.type,
      ts: row.ts.toISOString(),
      params: row.params,
    },
    queuedAt: row.queued_at.toISOString(),
  });
}

/** `jsonb` strings cannot hold U+0000 either, so param text goes through the same replacement. */
function storableParams(params: Alert['params']): string {
  const entries = Object.entries(params).map(([key, value]) => [
    key,
    typeof value === 'string' ? toPgText(value) : value,
  ]);
  return JSON.stringify(Object.fromEntries(entries));
}

export async function lastAccepted(db: Db, keys: readonly string[]): Promise<Map<string, number>> {
  if (keys.length === 0) {
    return new Map();
  }
  const rows = parseRows(
    AcceptedRow,
    await db
      .selectFrom('alert_rate_limits')
      .select(['alert_key', 'accepted_at'])
      .where('alert_key', '=', (eb) => eb.fn.any(pgArray('text', [...new Set(keys)])))
      .execute(),
  );
  return new Map(rows.map((row) => [row.alert_key, row.accepted_at.getTime()]));
}

export async function recordAccepted(db: Db, keys: readonly string[], atMs: number): Promise<void> {
  if (keys.length === 0) {
    return;
  }
  await db
    .insertInto('alert_rate_limits')
    .columns(['alert_key', 'accepted_at'])
    .expression((eb) =>
      eb
        .selectFrom(unnest<{ key: string }, 't'>('t', { key: pgArray('text', [...new Set(keys)]) }))
        .select(['t.key', sql<Date>`${new Date(atMs)}`.as('accepted_at')]),
    )
    .onConflict((conflict) =>
      conflict
        .column('alert_key')
        .doUpdateSet((eb) => ({ accepted_at: eb.ref('excluded.accepted_at') })),
    )
    .execute();
}

export async function forgetAcceptedBefore(db: Db, beforeMs: number): Promise<void> {
  await db.deleteFrom('alert_rate_limits').where('accepted_at', '<', new Date(beforeMs)).execute();
}

interface AlertBatchRow {
  readonly alert_key: string;
  readonly type: string;
  readonly ts: Date;
  readonly params: string;
}

/** Appends in order, counts them, then lists only the newest `capacity` of the session's. */
export async function holdAlerts(
  db: Db,
  sessionId: string,
  alerts: readonly Alert[],
  atMs: number,
  capacity: number,
): Promise<void> {
  if (alerts.length === 0) {
    return;
  }
  const batch = unnest<AlertBatchRow, 't'>(
    't',
    {
      alert_key: pgArray(
        'text',
        alerts.map((alert) => alert.alertKey),
      ),
      type: pgArray(
        'text',
        alerts.map((alert) => alert.type),
      ),
      ts: pgArray(
        'timestamptz',
        alerts.map((alert) => new Date(alert.ts)),
      ),
      params: pgArray(
        'jsonb',
        alerts.map((alert) => storableParams(alert.params)),
      ),
    },
    { ordinality: 'ord' },
  );
  await db
    .insertInto('held_alerts')
    .columns(['session_id', ...HELD_COLUMNS])
    .expression((eb) =>
      eb
        .selectFrom(batch)
        .select([
          sql<string>`${sessionId}::uuid`.as('session_id'),
          't.alert_key',
          't.type',
          't.ts',
          't.params',
          sql<Date>`${new Date(atMs)}`.as('queued_at'),
        ])
        .orderBy(sql.ref('t.ord')),
    )
    .execute();
  // A session whose alerts were not recorded keeps its NULL; `LEAST` would replace it.
  await db
    .updateTable('focus_sessions')
    .set({
      held_total: sql<number>`LEAST(held_total + ${alerts.length}::int, ${LIMITS.heldAlertsTotal}::int)`,
    })
    .where('id', '=', sessionId)
    .where('held_total', 'is not', null)
    .execute();
  await db
    .deleteFrom('held_alerts')
    .where('session_id', '=', sessionId)
    .where('id', 'not in', (eb) =>
      eb
        .selectFrom('held_alerts')
        .select('id')
        .where('session_id', '=', sessionId)
        .orderBy('id', 'desc')
        .limit(capacity),
    )
    .execute();
}

export async function listHeld(db: Db, sessionId: string, limit: number): Promise<QueuedAlert[]> {
  const rows = parseRows(
    HeldRow,
    await db
      .selectFrom('held_alerts')
      .select(HELD_COLUMNS)
      .where('session_id', '=', sessionId)
      .orderBy('id', 'desc')
      .limit(limit)
      .execute(),
  );
  return rows.reverse().map(toQueuedAlert);
}
