import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { isSupervisor } from './access.server';
import { loadRequestCounts } from './attention.server';
import { loadPestecDashboard } from './pestec-dashboard.server';

export const rangeDaysSchema = z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365)]);

export const getPestecDashboard = signedInFn({
  method: 'GET',
  description: 'Pestec dashboard: response times, bait eaten, sewer problems, mosquitoes and the review queue for a period',
})
  .validator(z.object({ rangeDays: rangeDaysSchema }))
  .handler(async ({ data, context }) => {
    const [dashboard, supervisor] = await Promise.all([
      loadPestecDashboard(data.rangeDays),
      isSupervisor(context.user.email),
    ]);
    return { ...dashboard, isSupervisor: supervisor };
  });

export const getRequestsWithoutComplaint = signedInFn({
  method: 'GET',
  description: 'Counts baiting requests with no complaint that need attention, which the complaint queue cannot list',
})
  .handler(async () => ({ count: (await loadRequestCounts()).withoutComplaint }));
