import { z } from 'zod';
import { isOurUpload, NOT_OUR_UPLOAD } from './attachments';
import { signedInFn } from 'zitejs/start';
import { requireSupervisor } from './access.server';
import { loadReviewBoard, sendBatch } from './activity-review.server';
import { loadReviewNavCount } from './attention.server';
import { MAX_BATCH_LOCATIONS } from './locations';
import { submissionKeySchema } from './offline-sync.server';
import { SIGN_LEVELS } from './sign-levels';
import { MAX_SUPPORTING } from './source-request';
import { refuseRetiredPestecAction } from './retired-workflows.server';

export const listActivityToReview = signedInFn({ method: 'GET', description: 'Lists locations with rodent activity that has not been sent to Pestec (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'review activity');
    return loadReviewBoard();
  });

export const getReviewCount = signedInFn({ method: 'GET', description: 'Counts the locations to review and the treatment failures still to send (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'review activity');
    return loadReviewNavCount();
  });

const count = z.number().int().min(0).max(999).nullable().optional();

export const sendRequestBatch = signedInFn({ method: 'POST', description: 'Creates one baiting request per location and sends Pestec one email for each (supervisors only)' })
  .validator(z.object({
    submissionKey: submissionKeySchema,
    items: z.array(z.object({
      locationRecordId: z.string().min(1),
      includedIds: z.array(z.string().min(1)).max(1000),
      confirmOpen: z.boolean(),
      activityLevel: z.enum(SIGN_LEVELS).nullable().optional(),
      foodAndGarbageSources: z.string().max(5000).optional(),
      harborageSitesObserved: z.string().max(5000).optional(),
      additionalInformation: z.string().max(5000).optional(),
      treeWellsWithActivity: count,
      catchBasinsWithActivity: count,
      photoUrls: z.array(z.string().url().refine(isOurUpload, NOT_OUR_UPLOAD)).max(3, 'Choose up to 3 photos per location.'),
      supportingIds: z.array(z.string().min(1)).max(MAX_SUPPORTING, `Choose up to ${MAX_SUPPORTING} supporting activities.`).optional(),
    })).min(1, 'Choose at least one location.').max(MAX_BATCH_LOCATIONS, `Send up to ${MAX_BATCH_LOCATIONS} locations at a time.`),
  }))
  .handler(async ({ data, context }) => {
    refuseRetiredPestecAction();
    await requireSupervisor(context.user, 'send baiting requests');
    return sendBatch(data, context.user);
  });
