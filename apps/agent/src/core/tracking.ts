import type { TrackingState } from '@deskpulse/shared/ingest';
import type { SampleBuffer } from './buffer.js';
import type { AgentLogger } from './logger.js';
import { loadTrackingState, saveTrackingState } from './tracking-state.js';

export interface TrackingOptions {
  readonly statePath: string;
  readonly buffer: Pick<SampleBuffer, 'clear'>;
  readonly logger: Pick<AgentLogger, 'info' | 'warn'>;
  /** Stops or restarts collecting. Called at once, before anything is written. */
  readonly onChange: (paused: boolean) => void;
}

/** Whether the user paused tracking, as the gateway last said (SPEC §4.4). */
export interface Tracking {
  readonly paused: boolean;
  /** Takes the state an ingest reply carries. Rejects if it could not be saved. */
  apply(state: TrackingState): Promise<void>;
}

/**
 * Pausing takes effect first and is then made durable: the flag, the state
 * file, then the unsent buffer. Resuming saves first, so a failure leaves the
 * agent paused.
 */
export async function createTracking(options: TrackingOptions): Promise<Tracking> {
  const { statePath, buffer, logger } = options;
  const loaded = await loadTrackingState(statePath);
  let paused = loaded.paused;
  // False while the disk may not match `paused`, so the next reply tries again.
  let saved = loaded.source !== 'unreadable';

  if (loaded.source === 'unreadable') {
    logger.warn({}, 'tracking state is unreadable; paused until the gateway answers');
  } else if (paused) {
    // A crash may have come between saving the pause and clearing the buffer.
    await buffer.clear();
    logger.info({}, 'tracking is paused');
  }

  async function pause(): Promise<void> {
    if (paused && saved) {
      return;
    }
    if (!paused) {
      paused = true;
      options.onChange(true);
      logger.info({}, 'tracking paused');
    }
    saved = false;
    await saveTrackingState(statePath, true);
    await buffer.clear();
    saved = true;
  }

  async function resume(): Promise<void> {
    if (!paused) {
      return;
    }
    await saveTrackingState(statePath, false);
    saved = true;
    paused = false;
    logger.info({}, 'tracking resumed');
    options.onChange(false);
  }

  return {
    get paused(): boolean {
      return paused;
    },
    apply: (state) => (state === 'paused' ? pause() : resume()),
  };
}
