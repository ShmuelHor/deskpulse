import type { Alert } from '@deskpulse/shared/alerts';
import { describe, expect, it } from 'vitest';

import { heldParams } from '../../../src/pages/focus/held-params.js';

const WORDS = { unknownApp: 'an unknown app', resource: (id: string): string => `the ${id}` };

function alert(type: Alert['type'], params: Alert['params']): Alert {
  return { alertKey: 'system:x', type, ts: '2026-11-08T09:00:00Z', params };
}

describe('heldParams', () => {
  it('names the resource, and the culprit held under its old name', () => {
    const old = alert('pressure-incident', { resource: 'cpu', peak: 55, comm: 'node' });

    expect(heldParams(old, WORDS)).toMatchObject({
      resource: 'the cpu',
      culprit: '\u2068node\u2069',
    });
  });

  it.each([[{ culprit: '' }], [{}]])('says the app is unknown for %o', (culprit) => {
    const params = heldParams(
      alert('pressure-incident', { resource: 'io', peak: 40, ...culprit }),
      WORDS,
    );

    expect(params['culprit']).toBe('an unknown app');
  });

  it('turns a growth held in bytes into MB', () => {
    const old = alert('memory-leak', { comm: 'node', bytesPerHour: 2_147_483_648 });

    expect(heldParams(old, WORDS)).toMatchObject({ mbPerHour: 2048 });
  });
});
