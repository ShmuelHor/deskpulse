import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../src/api/client.js';
import { isUnreachableError, servicesStatusOf } from '../../src/app/services-status.js';

const SERVER_ERROR = 503;
const NOT_FOUND = 404;
const LAST_DATA_MS = 1_700_000_000_000;

async function failedQuery(client: QueryClient, key: string, error: Error): Promise<void> {
  await client
    .fetchQuery({ queryKey: [key], queryFn: () => Promise.reject(error), retry: false })
    .catch(() => undefined);
}

describe('isUnreachableError', () => {
  it.each([
    ['a network failure', new TypeError('Failed to fetch'), true],
    ['a 5xx answer', new ApiError('x', SERVER_ERROR, 'down'), true],
    ['a 4xx answer', new ApiError('x', NOT_FOUND, 'missing'), false],
  ])('treats %s as unreachable: %s', (_name, error, expected) => {
    expect(isUnreachableError(error)).toBe(expected);
  });
});

describe('servicesStatusOf', () => {
  it('is reachable while no query has failed', async () => {
    const client = new QueryClient();
    await client.fetchQuery({ queryKey: ['ok'], queryFn: () => 'data' });

    expect(servicesStatusOf(client.getQueryCache())).toEqual({
      unreachable: false,
      dataFrom: undefined,
    });
  });

  it('is unreachable, with no data time, when the first request fails', async () => {
    const client = new QueryClient();
    await failedQuery(client, 'a', new TypeError('Failed to fetch'));

    expect(servicesStatusOf(client.getQueryCache())).toEqual({
      unreachable: true,
      dataFrom: undefined,
    });
  });

  it('reports the time of the freshest data when a later request fails', async () => {
    const client = new QueryClient();
    client.setQueryData(['ok'], 'data', { updatedAt: LAST_DATA_MS });
    await failedQuery(client, 'b', new ApiError('x', SERVER_ERROR, 'down'));

    expect(servicesStatusOf(client.getQueryCache())).toEqual({
      unreachable: true,
      dataFrom: LAST_DATA_MS,
    });
  });

  it('ignores a failure the services answered with a 4xx', async () => {
    const client = new QueryClient();
    await failedQuery(client, 'c', new ApiError('x', NOT_FOUND, 'missing'));

    expect(servicesStatusOf(client.getQueryCache()).unreachable).toBe(false);
  });
});
