import type { Alert, QueuedAlert } from '@deskpulse/shared/alerts';
import type { FocusEndReason, KnownApp, Profile, ProfileInput } from '@deskpulse/shared/focus';

import type { FocusSession, StoredSession } from '../domain/focus-session.js';

/** A session about to be stored. */
export interface NewFocusSession {
  readonly profileId: string;
  readonly startedAtMs: number;
  readonly endsAtMs: number;
  readonly mutedApps: readonly string[];
}

/** The sessions `ranLonger` looks at: those ending from `fromMs` up to, not including, `toMs`. */
export interface LongerQuery {
  readonly fromMs: number;
  readonly toMs: number;
  readonly nowMs: number;
  readonly durationMs: number;
}

/**
 * Everything the use cases need from storage, inside one transaction. The
 * Postgres adapter implements it; tests use an in-memory one.
 */
export interface FocusTransaction {
  /** Serializes writers until the transaction ends, so state changes never interleave. */
  readonly lock: () => Promise<void>;

  /** The session nothing has closed yet, which may be past its end time. */
  readonly openSession: () => Promise<FocusSession | null>;
  readonly startSession: (session: NewFocusSession) => Promise<FocusSession>;
  readonly endSession: (id: string, endedAtMs: number, reason: FocusEndReason) => Promise<void>;
  /** Moves an open session's end; a closed one is left as it is. */
  readonly setSessionEnd: (id: string, endsAtMs: number) => Promise<void>;
  /** Any session, open or closed. `null` when there is none. */
  readonly findSession: (id: string) => Promise<StoredSession | null>;
  /** The session that finished last: closed, or past its end at `nowMs`. */
  readonly lastFinishedSession: (nowMs: number) => Promise<StoredSession | null>;
  /** Whether a session that finished at `nowMs` and ended inside the window ran over `durationMs`. */
  readonly ranLonger: (query: LongerQuery) => Promise<boolean>;

  readonly listProfiles: (limit: number) => Promise<Profile[]>;
  readonly countProfiles: () => Promise<number>;
  /** `null` when there is no such profile. */
  readonly getProfile: (id: string) => Promise<Profile | null>;
  /** The oldest profile, used when a focus names none. `null` when there are none. */
  readonly defaultProfile: () => Promise<Profile | null>;
  readonly createProfile: (input: ProfileInput) => Promise<Profile>;
  /** `null` when there is no such profile. */
  readonly updateProfile: (id: string, input: ProfileInput) => Promise<Profile | null>;
  /** `false` when there is no such profile. */
  readonly deleteProfile: (id: string) => Promise<boolean>;

  readonly listKnownApps: (limit: number) => Promise<KnownApp[]>;
  /** Adds new apps and refreshes known ones. Returns how many were new. */
  readonly saveKnownApps: (apps: readonly KnownApp[]) => Promise<number>;

  /** When each of `keys` was last let through, for the keys still inside a window. */
  readonly lastAccepted: (keys: readonly string[]) => Promise<Map<string, number>>;
  readonly recordAccepted: (keys: readonly string[], atMs: number) => Promise<void>;
  /** Forgets keys let through before `beforeMs`; their windows are over. */
  readonly forgetAcceptedBefore: (beforeMs: number) => Promise<void>;

  /** Holds alerts for a session, counts them, then drops the listed ones beyond `capacity`. */
  readonly holdAlerts: (
    sessionId: string,
    alerts: readonly Alert[],
    atMs: number,
    capacity: number,
  ) => Promise<void>;
  /** The newest `limit` alerts the session holds, oldest first. */
  readonly listHeld: (sessionId: string, limit: number) => Promise<QueuedAlert[]>;
}

export interface FocusStore {
  /** Runs `work` in one transaction: committed when it resolves, rolled back when it throws. */
  readonly transaction: <T>(work: (tx: FocusTransaction) => Promise<T>) => Promise<T>;
}
