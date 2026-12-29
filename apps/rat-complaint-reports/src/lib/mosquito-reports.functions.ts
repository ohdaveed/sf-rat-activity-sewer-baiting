import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { loadMosquitoReports, loadPurTodoCount } from './mosquito-reports.server';
import { loadApplications } from './pesticide-applications.server';
import { APPLIED_RANGES, monthDays, summaryRows } from './pur-log';

export const getPurTodoCount = signedInFn({ method: 'GET', description: 'Counts mosquito reports still to enter in PUR' })
  .handler(() => loadPurTodoCount());

export const listMosquitoReports = signedInFn({ method: 'GET', description: 'Searches and pages mosquito reports logged by staff' })
  .validator(z.object({ page: z.number().int().min(0).max(100_000).default(0), query: z.string().trim().max(100).default(''), report: z.string().uuid().optional(), purToDo: z.boolean().default(false), hideDemo: z.boolean().default(false), technician: z.string().max(100).optional(), applied: z.enum(APPLIED_RANGES).optional(), missingEpa: z.boolean().default(false), untreated: z.boolean().default(false) }))
  .handler(({ data, context }) => loadMosquitoReports(data, context.user));

export const getMonthlyPesticideSummary = signedInFn({ method: 'GET', description: 'Totals the pesticide applied in San Francisco in one month, by product' })
  .validator(z.object({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/) }))
  .handler(async ({ data }) => {
    const { start, end } = monthDays(data.month);
    return summaryRows(await loadApplications(start, end));
  });
