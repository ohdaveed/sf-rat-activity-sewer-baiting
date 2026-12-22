import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { requireSupervisor } from './access.server';
import { submissionKeySchema } from './offline-sync.server';
import { AREA_FEET, MAX_SUPPORTING, SOURCE_TYPES } from './source-request';
import { sendSourceRequest } from './source-request.server';

const placedSource = z.object({
  type: z.enum(SOURCE_TYPES),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().trim().min(1, 'Enter the nearest address.').max(300),
  crossStreet: z.string().trim().max(200).optional(),
  zipCode: z.string().trim().max(20).optional(),
  exactSpot: z.string().trim().max(200).optional(),
  areaFeet: z.number().refine(feet => (AREA_FEET as readonly number[]).includes(feet), 'Choose an area size.').optional(),
}).refine(source => source.type !== 'Area' || source.areaFeet !== undefined, { message: 'Choose an area size.', path: ['areaFeet'] });

export const sendSourceBaitingRequest = signedInFn({ method: 'POST', description: 'Creates one baiting request for a source or small area and emails it to Pestec (supervisors only)' })
  .validator(z.object({
    submissionKey: submissionKeySchema,
    source: z.union([z.object({ activityId: z.string().min(1) }), placedSource]),
    supportingIds: z.array(z.string().min(1)).max(MAX_SUPPORTING, `Choose up to ${MAX_SUPPORTING} supporting activities.`),
    confirmOpen: z.boolean(),
    additionalInformation: z.string().max(5000).optional(),
    photoUrls: z.array(z.string().url()).max(3, 'Choose up to 3 photos.'),
  }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'send baiting requests');
    return sendSourceRequest(data, context.user);
  });
