import type { Query, QueryCache } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useSyncExternalStore } from 'react';

import { ApiError } from '../api/client.js';

const SERVER_ERROR = 500;

/** What the shell knows about the gateway's answers. */
export interface ServicesStatus {
  /** True while a request failed because the gateway or a service did not answer. */
  readonly unreachable: boolean;
  /** True while a request that had failed with no data is being tried again. */
  readonly retrying: boolean;
  /** When data last arrived (ms since the epoch), or `undefined` if none has. */
  readonly dataFrom: number | undefined;
}

const REACHABLE: ServicesStatus = { unreachable: false, retrying: false, dataFrom: undefined };

/** A refused connection, a timeout or a 5xx; a 4xx means the services did answer. */
export function isUnreachableError(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= SERVER_ERROR;
}

function failedUnreachable(query: Query): boolean {
  return query.state.status === 'error' && isUnreachableError(query.state.error);
}

/**
 * A query with no data goes back to `pending`, and forgets its error, while it
 * is fetched again. It has not recovered until that fetch succeeds.
 */
function retryingAfterFailure(query: Query): boolean {
  return query.state.status === 'pending' && query.state.errorUpdateCount > 0;
}

/**
 * Reads the queries something on screen uses: is any failing for lack of an
 * answer, and how old is their freshest data? Inactive entries (a hover
 * prefetch, a page the user left) say nothing about what is shown.
 *
 * `wasUnreachable` keeps the answer while a failed request is being retried.
 */
export function servicesStatusOf(cache: QueryCache, wasUnreachable = false): ServicesStatus {
  const queries = cache.getAll().filter((query) => query.isActive());
  const retrying = wasUnreachable && queries.some(retryingAfterFailure);
  if (!retrying && !queries.some(failedUnreachable)) {
    return REACHABLE;
  }
  const updated = queries.map((query) => query.state.dataUpdatedAt).filter((at) => at > 0);
  const dataFrom = updated.length === 0 ? undefined : Math.max(...updated);
  return { unreachable: true, retrying, dataFrom };
}

function sameStatus(a: ServicesStatus, b: ServicesStatus): boolean {
  return a.unreachable === b.unreachable && a.retrying === b.retrying && a.dataFrom === b.dataFrom;
}

/**
 * Whether the gateway is answering, derived from the requests the pages already
 * make, so the shell adds no polling of its own (SPEC §4.1).
 */
export function useServicesStatus(): ServicesStatus {
  const cache = useQueryClient().getQueryCache();
  const last = useRef<ServicesStatus>(REACHABLE);
  const getSnapshot = (): ServicesStatus => {
    const next = servicesStatusOf(cache, last.current.unreachable);
    if (!sameStatus(last.current, next)) {
      last.current = next;
    }
    return last.current;
  };
  return useSyncExternalStore((notify) => cache.subscribe(notify), getSnapshot, getSnapshot);
}
