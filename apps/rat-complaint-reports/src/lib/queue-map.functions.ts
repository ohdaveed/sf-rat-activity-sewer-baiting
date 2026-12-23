import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { requireSupervisor } from './access.server';
import { loadQueueMap, QUEUE_STATUS_OPTIONS } from './complaint-list.server';
import { QUEUE_DATE_RANGES } from './queue-triage';

export const listQueueMap = signedInFn({ method: 'GET', description: 'Every complaint that matches the queue filters, with its map location' })
  .validator(z.object({
    who: z.enum(['mine', 'all']).default('mine'),
    q: z.string().max(100).default(''),
    status: z.enum(QUEUE_STATUS_OPTIONS).default('Open'),
    inspectorId: z.string().trim().max(80).optional(),
    dateRange: z.enum(QUEUE_DATE_RANGES).optional(),
    needsPinOnly: z.boolean().optional(),
  }))
  .handler(async ({ data, context }) => {
    if (data.status === 'Archived') await requireSupervisor(context.user, 'see archived complaints');
    return loadQueueMap({ ...data, userId: context.user.id });
  });
