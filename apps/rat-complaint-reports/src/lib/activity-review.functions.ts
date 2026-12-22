import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { requireSupervisor } from './access.server';
import { createRequestFromActivity, loadReviewSpots } from './activity-review.server';
import { submissionKeySchema } from './offline-sync.server';
import { SIGN_LEVELS } from './sign-levels';

export const listActivityToReview = signedInFn({ method: 'GET', description: 'Lists rodent activity that has not been sent to Pestec (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'review activity');
    return loadReviewSpots();
  });

export const sendRequestFromActivity = signedInFn({ method: 'POST', description: 'Creates a baiting request from logged activity and emails Pestec (supervisors only)' })
  .validator(z.object({
    submissionKey: submissionKeySchema,
    activityIds: z.array(z.string().min(1)).min(1, 'Include at least one logged activity.').max(100),
    locationOfSewer: z.string().trim().min(1, 'Enter the sewer location.').max(500),
    crossStreet: z.string().max(300).optional(),
    zipCode: z.string().max(20).optional(),
    latitude: z.number().finite(),
    longitude: z.number().finite(),
    activityLevel: z.enum(SIGN_LEVELS).nullable().optional(),
    foodAndGarbageSources: z.string().max(5000).optional(),
    harborageSitesObserved: z.string().max(5000).optional(),
    additionalInformation: z.string().max(5000).optional(),
    treeWellsWithActivity: z.number().int().min(0).max(999).nullable().optional(),
    catchBasinsWithActivity: z.number().int().min(0).max(999).nullable().optional(),
    photoUrls: z.array(z.string().url()).max(3, 'Choose up to 3 photos.'),
  }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'send baiting requests');
    return createRequestFromActivity(data, context.user);
  });
