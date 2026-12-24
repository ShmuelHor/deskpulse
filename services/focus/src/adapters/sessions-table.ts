import { parseRow } from '@deskpulse/service-kit/sql';
import { FocusEndReason } from '@deskpulse/shared/focus';
import { type Kysely, type RawBuilder, sql } from 'kysely';
import { z } from 'zod';

import type { FocusSession, StoredSession } from '../domain/focus-session.js';
import type { LongerQuery, NewFocusSession } from '../use-cases/store.js';
import type { FocusDatabase } from './database.js';

type Db = Kysely<FocusDatabase>;

/** Any constant works; it only has to be the same for every focus writer. */
const FOCUS_LOCK_KEY = 18;

const SessionRow = z.object({
  id: z.string(),
  profile_id: z.string(),
  started_at: z.date(),
  ends_at: z.date(),
  muted_apps: z.array(z.string()),
});
type SessionRow = z.infer<typeof SessionRow>;

const COLUMNS = ['id', 'profile_id', 'started_at', 'ends_at', 'muted_apps'] as const;

const StoredRow = SessionRow.extend({
  profile_id: z.string().nullable(),
  ended_at: z.date().nullable(),
  end_reason: FocusEndReason.nullable(),
  held_total: z.number().int().min(0).nullable(),
});
type StoredRow = z.infer<typeof StoredRow>;

const STORED_COLUMNS = [...COLUMNS, 'ended_at', 'end_reason', 'held_total'] as const;

/** When a session ended, or will: the order finished sessions are compared in. */
const END = sql<Date>`coalesce(ended_at, ends_at)`;

function toStored(row: StoredRow): StoredSession {
  return {
    id: row.id,
    profileId: row.profile_id,
    startedAtMs: row.started_at.getTime(),
    endsAtMs: row.ends_at.getTime(),
    mutedApps: row.muted_apps,
    endedAtMs: row.ended_at?.getTime() ?? null,
    endReason: row.end_reason,
    heldTotal: row.held_total,
  };
}

function toSession(row: SessionRow): FocusSession {
  return {
    id: row.id,
    profileId: row.profile_id,
    startedAtMs: row.started_at.getTime(),
    endsAtMs: row.ends_at.getTime(),
    mutedApps: row.muted_apps,
  };
}

/** Blocks other writers (not readers) until the transaction ends. */
export async function lock(db: Db): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(${FOCUS_LOCK_KEY})`.execute(db);
}

export async function openSession(db: Db): Promise<FocusSession | null> {
  const row = parseRow(
    SessionRow,
    await db
      .selectFrom('focus_sessions')
      .select(COLUMNS)
      .where('ended_at', 'is', null)
      .executeTakeFirst(),
  );
  return row === null ? null : toSession(row);
}

export async function startSession(db: Db, session: NewFocusSession): Promise<FocusSession> {
  const row = parseRow(
    SessionRow,
    await db
      .insertInto('focus_sessions')
      .values({
        profile_id: session.profileId,
        started_at: new Date(session.startedAtMs),
        ends_at: new Date(session.endsAtMs),
        muted_apps: [...session.mutedApps],
        held_total: 0,
      })
      .returning(COLUMNS)
      .executeTakeFirst(),
  );
  if (row === null) {
    throw new Error('INSERT returned no row');
  }
  return toSession(row);
}

export async function endSession(
  db: Db,
  id: string,
  endedAtMs: number,
  reason: FocusEndReason,
): Promise<void> {
  await db
    .updateTable('focus_sessions')
    .set({ ended_at: new Date(endedAtMs), end_reason: reason })
    .where('id', '=', id)
    .execute();
}

export async function setSessionEnd(db: Db, id: string, endsAtMs: number): Promise<void> {
  await db
    .updateTable('focus_sessions')
    .set({ ends_at: new Date(endsAtMs) })
    .where('id', '=', id)
    .where('ended_at', 'is', null)
    .execute();
}

export async function findSession(db: Db, id: string): Promise<StoredSession | null> {
  const row = parseRow(
    StoredRow,
    await db
      .selectFrom('focus_sessions')
      .select(STORED_COLUMNS)
      .where('id', '=', id)
      .executeTakeFirst(),
  );
  return row === null ? null : toStored(row);
}

/** Closed, or past its end and not closed yet. */
const isFinished = (nowMs: number): RawBuilder<boolean> =>
  sql<boolean>`(ended_at IS NOT NULL OR ends_at <= ${new Date(nowMs)})`;

export async function lastFinishedSession(db: Db, nowMs: number): Promise<StoredSession | null> {
  const row = parseRow(
    StoredRow,
    await db
      .selectFrom('focus_sessions')
      .select(STORED_COLUMNS)
      .where(isFinished(nowMs))
      .orderBy(END, 'desc')
      .orderBy('started_at', 'desc')
      .limit(1)
      .executeTakeFirst(),
  );
  return row === null ? null : toStored(row);
}

export async function ranLonger(db: Db, query: LongerQuery): Promise<boolean> {
  const found = await db
    .selectFrom('focus_sessions')
    .select('id')
    .where(isFinished(query.nowMs))
    .where(END, '>=', new Date(query.fromMs))
    .where(END, '<', new Date(query.toMs))
    .where(
      sql<boolean>`${END} - started_at > ${query.durationMs}::double precision * interval '1 millisecond'`,
    )
    .limit(1)
    .executeTakeFirst();
  return found !== undefined;
}
