import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBuffer } from '../../apps/agent/src/core/buffer.js';
import { resolveAgentPaths } from '../../apps/agent/src/core/paths.js';
import { modeOf } from '../../apps/agent/src/core/private-fs.js';
import { createTracking } from '../../apps/agent/src/core/tracking.js';
import {
  loadTrackingState,
  TRACKING_STATE_FILE,
} from '../../apps/agent/src/core/tracking-state.js';
import { ensureEnvFile } from '../../scripts/lib/env-file.js';

const PRIVATE_DIR = 0o700;
const PRIVATE_FILE = 0o600;
const WORLD_READABLE_DIR = 0o755;
const WORLD_READABLE_FILE = 0o644;
const PERMISSIVE_UMASK = 0o000;

describe('ST15 file permissions', () => {
  it('[T02] npm run setup creates .env with mode 0600', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'deskpulse-st15-env-'));
    const envPath = join(dir, '.env');
    // A permissive umask must not loosen the file setup creates.
    const previousUmask = process.umask(PERMISSIVE_UMASK);
    try {
      const first = await ensureEnvFile(envPath);
      expect(first.created).toBe(true);
      expect(await modeOf(envPath)).toBe(PRIVATE_FILE);
      const secrets = await readFile(envPath, 'utf8');

      // Re-running keeps the secrets, and tightens a file that was loosened.
      await chmod(envPath, WORLD_READABLE_FILE);
      const second = await ensureEnvFile(envPath);
      expect(second.created).toBe(false);
      expect(second.fixedMode).toBe(true);
      expect(await modeOf(envPath)).toBe(PRIVATE_FILE);
      expect(await readFile(envPath, 'utf8')).toBe(secrets);
    } finally {
      process.umask(previousUmask);
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('[T12] agent state files are 0600 in a 0700 directory', async () => {
    const home = await mkdtemp(join(tmpdir(), 'deskpulse-st15-'));
    // A permissive umask must not loosen anything the agent creates.
    const previousUmask = process.umask(PERMISSIVE_UMASK);
    try {
      const paths = resolveAgentPaths({ HOME: home });
      // A buffer file left world-readable by an older run is tightened on startup.
      await mkdir(paths.bufferDir, { recursive: true, mode: WORLD_READABLE_DIR });
      await writeFile(join(paths.bufferDir, '2026-11-08T08.jsonl'), '', {
        mode: WORLD_READABLE_FILE,
      });

      const buffer = await createBuffer({ ...paths, logger: { warn: (): void => undefined } });
      await buffer.append([
        {
          kind: 'window',
          ts: new Date().toISOString(),
          wmClass: 'firefox',
          pid: 1,
          locked: false,
        },
      ]);

      expect(await modeOf(paths.stateDir)).toBe(PRIVATE_DIR);
      expect(await modeOf(paths.bufferDir)).toBe(PRIVATE_DIR);
      const files = await readdir(paths.bufferDir);
      expect(files.length).toBeGreaterThan(1);
      for (const file of files) {
        expect(await modeOf(join(paths.bufferDir, file))).toBe(PRIVATE_FILE);
      }
    } finally {
      process.umask(previousUmask);
      await rm(home, { recursive: true, force: true });
    }
  });

  it('the saved tracking pause is 0600 in a 0700 directory, and a corrupt one pauses', async () => {
    const home = await mkdtemp(join(tmpdir(), 'deskpulse-st15-'));
    const previousUmask = process.umask(PERMISSIVE_UMASK);
    try {
      const paths = resolveAgentPaths({ HOME: home });
      const buffer = await createBuffer({ ...paths, logger: { warn: (): void => undefined } });
      const statePath = join(paths.stateDir, TRACKING_STATE_FILE);
      const tracking = await createTracking({
        statePath,
        buffer,
        logger: { info: (): void => undefined, warn: (): void => undefined },
        onChange: (): void => undefined,
      });

      await tracking.apply('paused');

      expect(await modeOf(paths.stateDir)).toBe(PRIVATE_DIR);
      expect(await modeOf(statePath)).toBe(PRIVATE_FILE);
      await writeFile(statePath, '{"paused":');
      expect((await loadTrackingState(statePath)).paused).toBe(true);
    } finally {
      process.umask(previousUmask);
      await rm(home, { recursive: true, force: true });
    }
  });
});
