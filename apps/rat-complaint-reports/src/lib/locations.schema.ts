import { z } from 'zod';
import { LOCATION_KINDS, SAVED_LOCATION_TYPES } from './locations';
import { submissionKeySchema } from './offline-sync.server';

export const newLocationSchema = z.object({
  key: submissionKeySchema,
  kind: z.enum(LOCATION_KINDS),
  type: z.enum(SAVED_LOCATION_TYPES).optional(),
  address: z.string().trim().min(1, 'Enter an address or describe the spot.').max(300),
  crossStreet: z.string().max(200).optional(),
  zipCode: z.string().max(20).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});
