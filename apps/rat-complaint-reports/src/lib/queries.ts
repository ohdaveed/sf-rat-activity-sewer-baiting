import { queryOptions } from '@tanstack/react-query';
import { getComplaintDetails } from './reports.functions';

// Shared by the complaint page and the inspection page, so both read one cache entry.
export const complaintDetailQuery = (id: string) => queryOptions({
  queryKey: ['complaints', 'detail', id],
  queryFn: () => getComplaintDetails({ data: { id } }),
  // A missing complaint won't appear on retry, so show the error at once.
  retry: (failureCount, error) => !error.message.includes('No such complaint') && failureCount < 2,
});
