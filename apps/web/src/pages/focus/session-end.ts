import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Where the real end of a session is noted, by whoever knows it: the stop button here, or the
 * watcher when the session ran to its end time. Without a note the length is unknown.
 */
export function sessionEndKey(startedAt: string): QueryKey {
  return ['focusSessionEnd', startedAt];
}

export function noteSessionEnd(queryClient: QueryClient, startedAt: string, at: number): void {
  queryClient.setQueryData(sessionEndKey(startedAt), at);
}
