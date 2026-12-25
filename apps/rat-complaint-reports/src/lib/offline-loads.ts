import type { QueryClient } from '@tanstack/react-query';

/**
 * Page loaders wait for their queries. By default a query started with no signal waits until signal returns,
 * which would hold up the page, so make it try once and fail instead.
 */
export function failFastWithoutSignal(queryClient: QueryClient) {
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, networkMode: 'offlineFirst' } });
}

/** For a query a page loader shares with a component: a retry waiting for signal would hold up the loader too. */
export function retryOnlyWithSignal(failureCount: number) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return failureCount < 2;
}
