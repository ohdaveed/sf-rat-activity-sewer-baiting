import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { loadSurveillanceDashboard } from './surveillance-dashboard.server';

export const surveillanceRangeSchema = z.union([z.literal(30), z.literal(90), z.literal(365)]);
export const getSurveillanceDashboard = signedInFn({ method: 'GET', description: 'Reports mosquito sightings, staff pesticide use and authorized follow-up totals' })
  .validator(z.object({ range: surveillanceRangeSchema, includePractice: z.boolean() }))
  .handler(({ data, context }) => loadSurveillanceDashboard(data.range, data.includePractice, context.user));
