import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { loadPestecDashboard } from './pestec-dashboard.server';

export const rangeDaysSchema = z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365)]);

export const getPestecDashboard = signedInFn({
  method: 'GET',
  description: 'Pestec dashboard: response times, bait eaten, sewer problems, mosquitoes and the review queue for a period',
})
  .validator(z.object({ rangeDays: rangeDaysSchema }))
  .handler(async ({ data }) => loadPestecDashboard(data.rangeDays));
