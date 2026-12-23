import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import { vi } from 'vitest';

import type { GatewayClient } from '../../../src/api/gateway.js';

export const INACTIVE = { active: false };

/** A gateway that answers from the fixtures; `answer` changes a reply while a test runs. */
export function fakeClient(overrides: Record<string, unknown> = {}): {
  client: GatewayClient;
  request: ReturnType<typeof vi.fn>;
  answer: (name: string, value: unknown) => void;
} {
  const answers: Record<string, unknown> = {
    ...structuredClone(responseFixtures),
    getLayout: null,
    deleteProfile: undefined,
    ...overrides,
  };
  const request = vi.fn((name: string) => {
    const value = answers[name];
    // A function is a reply with a side effect, or one that changes over time.
    const answer: unknown = typeof value === 'function' ? value() : value;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  return {
    client: { request } as unknown as GatewayClient,
    request,
    answer: (name, value): void => {
      answers[name] = value;
    },
  };
}
