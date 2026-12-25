import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { loadMosquitoReports } from './mosquito-reports.server';

export const listMosquitoReports = signedInFn({ method: 'GET', description: 'Searches and pages mosquito reports logged by staff' })
  .validator(z.object({ page: z.number().int().min(0).max(100_000).default(0), query: z.string().trim().max(100).default(''), report: z.string().uuid().optional(), purToDo: z.boolean().default(false), hideDemo: z.boolean().default(false) }))
  .handler(({ data, context }) => loadMosquitoReports(data, context.user));
