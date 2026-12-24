import { randomUUID } from 'node:crypto';
import type { QueuedAlert } from '@deskpulse/shared/alerts';
import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import { LIMITS } from '@deskpulse/shared/limits';

import type { FocusSession, StoredSession } from '../src/domain/focus-session.js';
import { finishedAt, isFinished } from '../src/domain/summary.js';
import type { FocusStore, FocusTransaction } from '../src/use-cases/store.js';

interface State {
  profiles: Profile[];
  sessions: StoredSession[];
  knownApps: KnownApp[];
  accepted: [string, number][];
  held: (QueuedAlert & { sessionId: string })[];
}

export interface MemoryStore extends FocusStore {
  /** The committed state, for assertions. */
  readonly state: () => State;
}

const BASE_TIME_MS = Date.parse('2026-01-01T00:00:00.000Z');
const REPORT_GAP_MS = 1000;

function bind(state: State): FocusTransaction {
  const removeById = <T extends { id: string }>(items: T[], id: string): [T[], boolean] => {
    const kept = items.filter((item) => item.id !== id);
    return [kept, kept.length < items.length];
  };
  return {
    // One caller at a time already: every transaction runs on its own draft.
    lock: async (): Promise<void> => undefined,
    openSession: async (): Promise<FocusSession | null> => {
      const open = state.sessions.find((s) => s.endedAtMs === null);
      // The open session always has its profile: deleting that one is refused.
      return open === undefined ? null : { ...open, profileId: open.profileId ?? '' };
    },
    startSession: async (session): Promise<FocusSession> => {
      const stored = { ...session, id: randomUUID(), mutedApps: [...session.mutedApps] };
      state.sessions.push({ ...stored, endedAtMs: null, endReason: null, heldTotal: 0 });
      return stored;
    },
    endSession: async (id, endedAtMs, endReason): Promise<void> => {
      state.sessions = state.sessions.map((s) =>
        s.id === id ? { ...s, endedAtMs, endReason } : s,
      );
    },
    setSessionEnd: async (id, endsAtMs): Promise<void> => {
      state.sessions = state.sessions.map((s) =>
        s.id === id && s.endedAtMs === null ? { ...s, endsAtMs } : s,
      );
    },
    findSession: async (id) => state.sessions.find((s) => s.id === id) ?? null,
    lastFinishedSession: async (nowMs) =>
      state.sessions
        .filter((s) => isFinished(s, nowMs))
        .sort((a, b) => finishedAt(b) - finishedAt(a) || b.startedAtMs - a.startedAtMs)[0] ?? null,
    ranLonger: async ({ fromMs, toMs, nowMs, durationMs }) =>
      state.sessions.some(
        (s) =>
          isFinished(s, nowMs) &&
          finishedAt(s) >= fromMs &&
          finishedAt(s) < toMs &&
          finishedAt(s) - s.startedAtMs > durationMs,
      ),
    listProfiles: async (limit) => state.profiles.slice(0, limit),
    countProfiles: async () => state.profiles.length,
    getProfile: async (id) => state.profiles.find((p) => p.id === id) ?? null,
    defaultProfile: async () => state.profiles[0] ?? null,
    createProfile: async (input): Promise<Profile> => {
      const profile = { id: randomUUID(), ...input };
      state.profiles.push(profile);
      return profile;
    },
    updateProfile: async (id, input): Promise<Profile | null> => {
      if (!state.profiles.some((p) => p.id === id)) {
        return null;
      }
      const updated = { id, ...input };
      state.profiles = state.profiles.map((p) => (p.id === id ? updated : p));
      return updated;
    },
    deleteProfile: async (id): Promise<boolean> => {
      const [kept, removed] = removeById(state.profiles, id);
      state.profiles = kept;
      return removed;
    },
    listKnownApps: async (limit) =>
      [...state.knownApps].sort((a, b) => a.appId.localeCompare(b.appId)).slice(0, limit),
    saveKnownApps: async (apps): Promise<number> => {
      let added = 0;
      // One report shares a time, as in the database; each report is later.
      const latest = Math.max(
        BASE_TIME_MS,
        ...state.knownApps
          .map((known) => Date.parse(known.firstSeenAt ?? ''))
          .filter(Number.isFinite),
      );
      const firstSeenAt = new Date(latest + REPORT_GAP_MS).toISOString();
      for (const incoming of apps) {
        const app = { ...incoming, firstSeenAt };
        const existing = state.knownApps.find((known) => known.appId === app.appId);
        if (existing === undefined) {
          state.knownApps.push(app);
          added += 1;
          continue;
        }
        const refreshed = {
          ...app,
          name: app.name ?? existing.name,
          firstSeenAt: existing.firstSeenAt,
        };
        state.knownApps = state.knownApps.map((k) => (k.appId === app.appId ? refreshed : k));
      }
      return added;
    },
    lastAccepted: async (keys) => new Map(state.accepted.filter(([key]) => keys.includes(key))),
    recordAccepted: async (keys, atMs): Promise<void> => {
      state.accepted = [
        ...state.accepted.filter(([key]) => !keys.includes(key)),
        ...keys.map((key): [string, number] => [key, atMs]),
      ];
    },
    forgetAcceptedBefore: async (beforeMs): Promise<void> => {
      state.accepted = state.accepted.filter(([, atMs]) => atMs >= beforeMs);
    },
    holdAlerts: async (sessionId, alerts, atMs, capacity): Promise<void> => {
      const queuedAt = new Date(atMs).toISOString();
      const others = state.held.filter((h) => h.sessionId !== sessionId);
      const own = [
        ...state.held.filter((h) => h.sessionId === sessionId),
        ...alerts.map((alert) => ({ sessionId, alert, queuedAt })),
      ].slice(-capacity);
      state.held = [...others, ...own];
      state.sessions = state.sessions.map((s) =>
        s.id === sessionId && s.heldTotal !== null
          ? { ...s, heldTotal: Math.min(s.heldTotal + alerts.length, LIMITS.heldAlertsTotal) }
          : s,
      );
    },
    listHeld: async (sessionId, limit) =>
      state.held
        .filter((h) => h.sessionId === sessionId)
        .slice(-limit)
        .map(({ alert, queuedAt }) => ({ alert, queuedAt })),
  };
}

/** An in-memory store with the Postgres store's semantics, rolling back when `work` throws. */
export function createMemoryStore(initial: Partial<State> = {}): MemoryStore {
  let committed: State = {
    profiles: [],
    sessions: [],
    knownApps: [],
    accepted: [],
    held: [],
    ...initial,
  };
  return {
    state: () => committed,
    transaction: async <T>(work: (tx: FocusTransaction) => Promise<T>): Promise<T> => {
      const draft = structuredClone(committed);
      const result = await work(bind(draft));
      committed = draft;
      return result;
    },
  };
}
