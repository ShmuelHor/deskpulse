import { lstat, readFile } from 'node:fs/promises';
import { z } from 'zod';
import { ensurePrivateFile, writePrivateFileAtomic } from './private-fs.js';

/** In `~/.local/state/deskpulse`, so the pause outlives a restart or a crash. */
export const TRACKING_STATE_FILE = 'tracking-state.json';

const TrackingStateFile = z.strictObject({ paused: z.boolean() });

export interface LoadedTracking {
  readonly paused: boolean;
  /** `missing` is a first run; `unreadable` is a file that says nothing trustworthy. */
  readonly source: 'file' | 'missing' | 'unreadable';
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/**
 * The saved pause. A first run is not paused. A file that is there but cannot
 * be read or parsed counts as paused: the agent then asks the gateway with an
 * empty batch instead of collecting on a guess (SPEC §4.4).
 */
export async function loadTrackingState(path: string): Promise<LoadedTracking> {
  try {
    // The link itself: a dangling one is not a first run.
    await lstat(path);
  } catch (error: unknown) {
    return isMissing(error)
      ? { paused: false, source: 'missing' }
      : { paused: true, source: 'unreadable' };
  }
  try {
    await ensurePrivateFile(path);
    const state = TrackingStateFile.parse(JSON.parse(await readFile(path, 'utf8')));
    return { paused: state.paused, source: 'file' };
  } catch {
    return { paused: true, source: 'unreadable' };
  }
}

/** Atomic and `0600`: a crash leaves the old state or the new one. */
export async function saveTrackingState(path: string, paused: boolean): Promise<void> {
  await writePrivateFileAtomic(path, JSON.stringify(TrackingStateFile.parse({ paused })));
}
