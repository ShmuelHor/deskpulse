/** One of the reads behind a widget, so loading, failed and empty never look alike (DESIGN §7). */
export type Read<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly onRetry: () => void }
  | { readonly status: 'ready'; readonly value: T };

interface QueryState<D> {
  readonly data: D | undefined;
  readonly isError: boolean;
  readonly refetch: () => unknown;
}

/** The state of a query, with what the widget needs from its data. Older data beats a failed refetch. */
export function readOf<D, T>(
  { data, isError, refetch }: QueryState<D>,
  select: (data: D) => T,
): Read<T> {
  if (data !== undefined) {
    return { status: 'ready', value: select(data) };
  }
  return isError ? { status: 'error', onRetry: (): void => void refetch() } : { status: 'loading' };
}
