import { z } from 'zod';
import { isOurUpload, NOT_OUR_UPLOAD } from './attachments';
import { signedInFn } from 'zitejs/start';
import { getMyWorkPhoneRecord, saveMyWorkPhoneRecord } from './baiting.server';

const attachmentSchema = z.array(z.object({ url: z.string().url().refine(isOurUpload, NOT_OUR_UPLOAD), filename: z.string().min(1) })).max(3).optional();

export const getMyWorkPhone = signedInFn({
  method: 'GET',
  description: 'Gets the signed-in technician work phone from Technician Profiles',
}).handler(async ({ context }) => getMyWorkPhoneRecord(context.user.id));

export const saveMyWorkPhone = signedInFn({
  method: 'POST',
  description: 'Saves the signed-in technician work phone in Technician Profiles',
})
  .validator(z.object({ workPhone: z.string().trim().max(40) }))
  .handler(async ({ data, context }) => saveMyWorkPhoneRecord(context.user.id, data.workPhone));
