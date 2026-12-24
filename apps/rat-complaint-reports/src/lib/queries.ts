import { queryOptions } from '@tanstack/react-query';
import { isMissingRecord } from './missing-record';
import { getComplaintDetails } from './reports.functions';

// Shared by the complaint page and the inspection page, so both read one cache entry.
export const complaintDetailQuery = (id: string) => queryOptions({
  queryKey: ['complaints', 'detail', id],
  queryFn: () => getComplaintDetails({ data: { id } }),
  staleTime: 30_000,
  gcTime: 24 * 60 * 60 * 1000,
  networkMode: 'offlineFirst',
  // A missing complaint won't appear on retry, and offline checks should fall back immediately.
  retry: (failureCount, error) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    return !isMissingRecord(error) && failureCount < 2;
  },
});
