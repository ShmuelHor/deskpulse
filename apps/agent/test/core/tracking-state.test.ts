import { chmod, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modeOf } from '../../src/core/private-fs.js';
import {
  loadTrackingState,
  saveTrackingState,
  TRACKING_STATE_FILE,
} from '../../src/core/tracking-state.js';

const PRIVATE_FILE = 0o600;
const WORLD_READABLE = 0o644;

describe('tracking state file', () => {
  let dir: string;
  let path: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'deskpulse-tracking-'));
    path = join(dir, TRACKING_STATE_FILE);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('is not paused on a first run', async () => {
    expect(await loadTrackingState(path)).toEqual({ paused: false, source: 'missing' });
  });

  it('keeps the pause, in a 0600 file', async () => {
    await saveTrackingState(path, true);

    expect(await loadTrackingState(path)).toEqual({ paused: true, source: 'file' });
    expect(await modeOf(path)).toBe(PRIVATE_FILE);
  });

  it('tightens a loosened file when it reads it', async () => {
    await saveTrackingState(path, false);
    await chmod(path, WORLD_READABLE);

    await loadTrackingState(path);

    expect(await modeOf(path)).toBe(PRIVATE_FILE);
  });

  it.each(['', '{"paused":', '{"paused":"yes"}', '{"paused":false,"more":1}', 'null'])(
    'starts paused on the corrupt content %j',
    async (content) => {
      await writeFile(path, content);

      expect(await loadTrackingState(path)).toEqual({ paused: true, source: 'unreadable' });
    },
  );

  it('starts paused on a dangling symlink, which is not a first run', async () => {
    await symlink(join(dir, 'gone'), path);

    expect(await loadTrackingState(path)).toEqual({ paused: true, source: 'unreadable' });
  });

  it('ignores the temporary file a killed write left behind', async () => {
    await saveTrackingState(path, true);
    await writeFile(`${path}.tmp`, '{"pau');

    expect(await loadTrackingState(path)).toEqual({ paused: true, source: 'file' });
    expect(await readFile(path, 'utf8')).toBe('{"paused":true}');
  });
});
