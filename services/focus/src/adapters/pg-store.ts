import { createQueryBuilder, inTransaction } from '@deskpulse/service-kit/sql';
import type { Kysely, PostgresPool } from 'kysely';

import type { FocusStore, FocusTransaction } from '../use-cases/store.js';
import * as alerts from './alerts-table.js';
import type { FocusDatabase } from './database.js';
import * as knownApps from './known-apps-table.js';
import * as profiles from './profiles-table.js';
import * as sessions from './sessions-table.js';

function bind(db: Kysely<FocusDatabase>): FocusTransaction {
  return {
    lock: () => sessions.lock(db),
    openSession: () => sessions.openSession(db),
    startSession: (session) => sessions.startSession(db, session),
    endSession: (id, endedAtMs, reason) => sessions.endSession(db, id, endedAtMs, reason),
    setSessionEnd: (id, endsAtMs) => sessions.setSessionEnd(db, id, endsAtMs),
    findSession: (id) => sessions.findSession(db, id),
    lastFinishedSession: (nowMs) => sessions.lastFinishedSession(db, nowMs),
    ranLonger: (query) => sessions.ranLonger(db, query),
    listProfiles: (limit) => profiles.listProfiles(db, limit),
    countProfiles: () => profiles.countProfiles(db),
    getProfile: (id) => profiles.getProfile(db, id),
    defaultProfile: () => profiles.defaultProfile(db),
    createProfile: (input) => profiles.createProfile(db, input),
    updateProfile: (id, input) => profiles.updateProfile(db, id, input),
    deleteProfile: (id) => profiles.deleteProfile(db, id),
    listKnownApps: (limit) => knownApps.listKnownApps(db, limit),
    saveKnownApps: (apps) => knownApps.saveKnownApps(db, apps),
    lastAccepted: (keys) => alerts.lastAccepted(db, keys),
    recordAccepted: (keys, atMs) => alerts.recordAccepted(db, keys, atMs),
    forgetAcceptedBefore: (beforeMs) => alerts.forgetAcceptedBefore(db, beforeMs),
    holdAlerts: (sessionId, items, atMs, capacity) =>
      alerts.holdAlerts(db, sessionId, items, atMs, capacity),
    listHeld: (sessionId, limit) => alerts.listHeld(db, sessionId, limit),
  };
}

/** The focus store on Postgres. Kysely sends every value as a bind parameter (SECURITY A8). */
export function createPgStore(pool: PostgresPool): FocusStore {
  const db = createQueryBuilder<FocusDatabase>(pool);
  return {
    transaction: (work) => inTransaction(db, (trx) => work(bind(trx))),
  };
}
