import type { AppId } from '@deskpulse/shared/common';
import type { WindowSample } from '@deskpulse/shared/ingest';

/** What stands in for a window sample that must not be recorded. It is stored nowhere. */
const HIDDEN_APP: AppId = 'excluded';
const HIDDEN_PID = 1;

/**
 * A "screen locked" sample that names no app. Removing a window sample would let sessions count
 * its time for the app before it; this ends that app's session there instead.
 */
export function anonymousSample(sample: WindowSample): WindowSample {
  return { ...sample, wmClass: HIDDEN_APP, pid: HIDDEN_PID, locked: true };
}
