import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import {
  createStandaloneBaitingRequest,
  deleteBaitingRequestRecord,
  exportFilteredBaitingCsv,
  findDuplicateBaiting,
  getMyWorkPhoneRecord,
  listBaitingRequestsPage,
  loadBaitingRequestDetail,
  saveMyWorkPhoneRecord,
  updateBaitingRequestRecord,
} from './baiting.server';
import { signLevelsInput } from './sign-levels.server';
import {
  BAITING_LEVELS,
  BAITING_PESTEC_STATUS_FILTERS,
  BAITING_PESTS,
  BAITING_RANGES,
  BAITING_SIGNS,
  BAITING_SORT_FIELDS,
  BAITING_STATUS_FILTERS,
} from './baiting.types';

const listFilterSchema = z.object({
  who: z.enum(['mine', 'all']).default('all'),
  q: z.string().max(120).default(''),
  status: z.enum(BAITING_STATUS_FILTERS).default('All'),
  pestecStatus: z.enum(BAITING_PESTEC_STATUS_FILTERS).default('All'),
  sign: z.union([z.literal(''), z.enum(BAITING_SIGNS)]).default(''),
  level: z.union([z.literal(''), z.enum(BAITING_LEVELS)]).default(''),
  tech: z.string().max(100).default(''),
  range: z.enum(BAITING_RANGES).default('all'),
  sortBy: z.enum(BAITING_SORT_FIELDS).default('dateObserved'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
  page: z.number().int().min(0).max(500).default(0),
});

const attachmentSchema = z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).max(3).optional();

const baitingPayloadSchema = z.object({
  locationOfSewer: z.string().trim().min(1, 'Enter the sewer location.').max(500),
  crossStreet: z.string().max(300).optional(),
  zipCode: z.string().max(20).optional(),
  latitude: z.number().finite().nullable().optional(),
  longitude: z.number().finite().nullable().optional(),
  dateActivityObserved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date activity was observed.'),
  complaintIdEntered: z.string().max(60).optional(),
  observedRodentActivity: z.array(z.enum(BAITING_SIGNS)).min(1, 'Select at least one observed sign.'),
  signLevels: signLevelsInput,
  pestsObserved: z.array(z.enum(BAITING_PESTS)).default([]),
  otherActivityNote: z.string().max(1000).optional(),
  cockroachesInCatchBasin: z.boolean().default(false),
  mosquitoLarvaeInCatchBasin: z.boolean().default(false),
  treeWellsWithActivity: z.number().int().min(0).max(999).nullable().optional(),
  catchBasinsWithActivity: z.number().int().min(0).max(999).nullable().optional(),
  activityLevel: z.enum(BAITING_LEVELS),
  foodAndGarbageSources: z.string().max(5000).optional(),
  harborageSitesObserved: z.string().max(5000).optional(),
  additionalInformation: z.string().max(5000).optional(),
  photosOrMaps: attachmentSchema,
});

export const listBaitingRequests = signedInFn({
  method: 'GET',
  description: 'Searches, filters, sorts, and pages sewer baiting requests',
})
  .validator(listFilterSchema)
  .handler(async ({ data, context }) => listBaitingRequestsPage(data, context.user.id));

export const exportBaitingRequestsCsv = signedInFn({
  method: 'GET',
  description: 'Exports currently filtered sewer baiting requests as privacy-safe CSV',
})
  .validator(listFilterSchema.omit({ page: true }))
  .handler(async ({ data, context }) => exportFilteredBaitingCsv(data, context.user.id));

export const checkDuplicateBaitingRequests = signedInFn({
  method: 'GET',
  description: 'Checks for recent (30-day) sewer baiting requests within ~150 ft or matching Complaint ID / intersection',
})
  .validator(
    z.object({
      excludeId: z.string().optional(),
      latitude: z.number().finite().nullable().optional(),
      longitude: z.number().finite().nullable().optional(),
      complaintId: z.string().max(60).optional(),
      location: z.string().max(500).optional(),
      crossStreet: z.string().max(300).optional(),
    }),
  )
  .handler(async ({ data }) => findDuplicateBaiting(data));

export const getBaitingRequestDetail = signedInFn({
  method: 'GET',
  description: 'Loads a single sewer baiting request with linked complaint and Pestec responses',
})
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => loadBaitingRequestDetail(data.id, context.user));

export const createBaitingRequest = signedInFn({
  method: 'POST',
  description: 'Creates a standalone sewer baiting request, emails Pestec, and alerts Mosquito alerts if larvae are flagged',
})
  .validator(
    baitingPayloadSchema.extend({
      submissionKey: z.string().uuid(),
      saveWithoutSending: z.boolean().optional(),
    }),
  )
  .handler(async ({ data, context }) => createStandaloneBaitingRequest(data, context.user));

export const updateBaitingRequest = signedInFn({
  method: 'POST',
  description: 'Updates a sewer baiting request (creator or supervisor only) and flags Needs Resend when previously sent',
})
  .validator(baitingPayloadSchema.extend({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => updateBaitingRequestRecord(data, context.user));

export const deleteBaitingRequest = signedInFn({
  method: 'POST',
  description: 'Deletes a sewer baiting request (creator or supervisor only)',
})
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => deleteBaitingRequestRecord(data.id, context.user));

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
