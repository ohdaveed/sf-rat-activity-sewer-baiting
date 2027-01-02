import { z } from 'zod';
import { isOurUpload, NOT_OUR_UPLOAD } from './attachments';
import { signedInFn } from 'zitejs/start';
import { zite } from './db.server';
import { loadVisibleComplaint, requireSupervisor } from './access.server';
import { loadReviewSpots } from './activity-spots.server';
import { submissionKeySchema } from './offline-sync.server';
import { toNoteView } from './reports.server';
import { requestAgainSchema } from './request-again';
import { requestAgain } from './request-again.server';
import { setCovered } from './request-support.server';
import { AREA_FEET, MAX_SUPPORTING, SOURCE_TYPES } from './source-request';
import { requestsHere, sendSourceRequest } from './source-request.server';
import { refuseRetiredPestecAction } from './retired-workflows.server';

/** The parts of a logged source the map doesn't carry. */
export const getSourceActivity = signedInFn({ method: 'GET', description: 'Photos, details, linked complaints and earlier requests for one activity a supervisor wants treated (supervisors only)' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'send baiting requests');
    const [spot] = await loadReviewSpots({ ids: [data.id] });
    return spot ? {
      photos: spot.photos,
      complaintIds: spot.complaintIds,
      foodAndGarbageSources: spot.foodAndGarbageSources,
      harborageSitesObserved: spot.harborageSitesObserved,
      treeWellsWithActivity: spot.treeWellsWithActivity,
      catchBasinsWithActivity: spot.catchBasinsWithActivity,
      requests: await requestsHere({ locationRecordId: spot.locationRecordId }),
    } : null;
  });

export const getRequestsAtPoint = signedInFn({ method: 'GET', description: 'Baiting requests not sent or not finished at a point a supervisor placed on the map (supervisors only)' })
  .validator(z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'send baiting requests');
    return requestsHere(data);
  });

export const listNotesForComplaints = signedInFn({ method: 'GET', description: 'Staff notes on up to 20 complaints (supervisors only). These never go to Pestec.' })
  .validator(z.object({ complaintIds: z.array(z.string().min(1)).min(1).max(20) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'read staff notes here');
    return Promise.all([...new Set(data.complaintIds)].map(async id => {
      const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id }));
      const { records } = await zite.complaintNotes.findAll({ filters: { complaint: complaint.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] });
      return { id: complaint.id, complaintId: complaint.complaintId ?? '', notes: records.map(toNoteView) };
    }));
  });

export const setActivityCovered = signedInFn({ method: 'POST', description: 'Marks supporting activity as covered by a sent request, or puts it back in Review (supervisors only)' })
  .validator(z.object({ requestId: z.string().min(1), activityIds: z.array(z.string().min(1)).min(1).max(MAX_SUPPORTING), covered: z.boolean() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'mark activity as covered');
    await setCovered(data);
    return { saved: data.activityIds.length };
  });

const placedSource = z.object({
  type: z.enum(SOURCE_TYPES, 'Say whether this is a sewer manhole, tree well burrow or area.'),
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
    photoUrls: z.array(z.string().url().refine(isOurUpload, NOT_OUR_UPLOAD)).max(3, 'Choose up to 3 photos.'),
  }))
  .handler(async ({ data, context }) => {
    refuseRetiredPestecAction();
    await requireSupervisor(context.user, 'send baiting requests');
    return sendSourceRequest(data, context.user);
  });

export const sendRequestAgain = signedInFn({ method: 'POST', description: 'Makes a second baiting request for locations Pestec did not bait and emails it to Pestec (supervisors only)' })
  .validator(requestAgainSchema)
  .handler(async ({ data, context }) => {
    refuseRetiredPestecAction();
    await requireSupervisor(context.user, 'ask Pestec again');
    return requestAgain(data, context.user);
  });
