import { signedInFn } from 'zitejs/start';
import { loadRequestCounts } from './attention.server';

export const getRequestsWithoutComplaint = signedInFn({
  method: 'GET',
  description: 'Counts baiting requests with no complaint that need attention, which the complaint queue cannot list',
})
  .handler(async () => ({ count: (await loadRequestCounts()).withoutComplaint }));
