import type { QueryClient } from '@tanstack/react-query';

/**
 * Page loaders wait for their queries. By default a query with no signal waits until signal returns, which would
 * hold up the page, so make it fail instead. 'offlineFirst' isn't enough: it still waits between retries, and a
 * loader joins a refresh already waiting on screen.
 */
export function failFastWithoutSignal(queryClient: QueryClient) {
  const defaults = queryClient.getDefaultOptions();
  // 'always' would also stop the refresh when signal returns, so that is turned back on.
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, networkMode: 'always', refetchOnReconnect: true } });
}

/** For a query a page loader shares with a component: a retry waiting for signal would hold up the loader too. */
export function retryOnlyWithSignal(failureCount: number) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return failureCount < 2;
}
