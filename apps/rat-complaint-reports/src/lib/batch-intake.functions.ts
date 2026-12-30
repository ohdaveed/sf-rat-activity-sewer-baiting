import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { findExistingComplaintIds } from './complaints-csv.server';

/**
 * Checks up to 100 Complaint IDs in a single query so the batch PDF/scan queue
 * can immediately flag "Already in app" duplicates (including archived rows).
 */
export const checkExistingComplaintIds = signedInFn({
  method: 'POST',
  description: 'Checks up to 100 Complaint IDs against existing complaints for duplicate detection',
})
  .validator(z.object({
    complaintIds: z.array(z.string().trim().min(1).max(40)).max(100),
  }))
  .handler(async ({ data, context }) => ({ existing: await findExistingComplaintIds(context.user, data.complaintIds) }));
