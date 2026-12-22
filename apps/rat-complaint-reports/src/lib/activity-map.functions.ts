import { signedInFn } from 'zitejs/start';
import { z } from 'zod';
import { loadActivityMapData } from './activity-map.server';
import { isAreaFeet } from './area-history';
import { requireSupervisor } from './access.server';

export const getActivityMapData = signedInFn({
  method: 'GET',
  description: 'San Francisco Activity Map: non-archived complaints, activity areas, baiting requests, and staff list (no complainant PII)',
}).handler(async () => loadActivityMapData());

export const getAreaHistory = signedInFn({
  method: 'GET',
  description: 'Area history (supervisors only): every complaint, activity area, baiting request and Pestec treatment near one point (no complainant PII)',
})
  .validator(z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), feet: z.number().refine(isAreaFeet) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'see area history');
    return loadActivityMapData({ center: { latitude: data.latitude, longitude: data.longitude }, feet: data.feet });
  });
