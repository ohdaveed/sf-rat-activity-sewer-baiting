import { z } from 'zod';
import { isOurUpload, NOT_OUR_UPLOAD } from './attachments';
import { signedInFn, ZiteError } from 'zitejs/start';
import { archiveTablesOn, zite } from './db.server';
import { complaintAccess, isSupervisor, loadVisibleComplaint, requireSupervisor } from './access.server';
import { canChangeTreatment } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import { ACTIVITY_SIGNS } from './case-file-logic';
import { LOCATION_KINDS, SAVED_LOCATION_TYPES, TREATMENT_POINTS } from './locations';
import { newLocationSchema } from './locations.schema';
import {
  assignActivityToLocation, createLocationForComplaint, linkComplaintToLocation, listLocationsWithCounts, loadLocationPage, loadLocations,
  mergeLocations, resolveLocation, saveInspectionNumber, setLocationArchived, suggestForComplaint, updateLocationRecord,
} from './locations.server';
import { saveLoggedActivity } from './logged-activity.server';
import { isOtherPestsOnly } from './pest-details';
import { SIGN_LEVELS } from './sign-levels';

const id = z.string().min(1).max(64);

export const listLocations = signedInFn({ method: 'GET', description: 'Lists locations with their complaint, inspection and unsent activity counts' })
  .handler(async () => listLocationsWithCounts());

export const listLocationChoices = signedInFn({ method: 'GET', description: 'Lists locations to choose from when logging activity' })
  .handler(async () => loadLocations());

export const getLocation = signedInFn({ method: 'GET', description: 'Loads one location with its complaints, inspections, activity, requests and treatments' })
  .validator(z.object({ id }))
  .handler(async ({ data, context }) => {
    const supervisor = await isSupervisor(context.user.email);
    return { ...(await loadLocationPage(data.id, { id: context.user.id, isSupervisor: supervisor })), isSupervisor: supervisor, userId: context.user.id };
  });

export const updateLocation = signedInFn({ method: 'POST', description: 'Corrects a location’s address, pin or nearby addresses (whoever added or visited it, or a supervisor)' })
  .validator(z.object({
    id,
    kind: z.enum(LOCATION_KINDS),
    type: z.enum(SAVED_LOCATION_TYPES).optional(),
    address: z.string().trim().min(1, 'Enter an address or describe the spot.').max(300),
    crossStreet: z.string().max(200).optional(),
    zipCode: z.string().max(20).optional(),
    blockLot: z.string().max(60).optional(),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
    nearbyIds: z.array(id).max(50),
    otherNearbyAddresses: z.string().max(2000).optional(),
  }))
  .handler(async ({ data, context }) => updateLocationRecord(data, { id: context.user.id, isSupervisor: await isSupervisor(context.user.email) }));

export const mergeLocation = signedInFn({ method: 'POST', description: 'Moves everything from one location into another (supervisors only)' })
  .validator(z.object({ fromId: id, intoId: id }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'merge locations');
    return mergeLocations(data.fromId, data.intoId);
  });

export const archiveLocation = signedInFn({ method: 'POST', description: 'Archives or restores a location (supervisors only)' })
  .validator(z.object({ id, archived: z.boolean() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'archive locations');
    await setLocationArchived(data.id, data.archived);
  });

export const assignActivityLocation = signedInFn({ method: 'POST', description: 'Files unsent activity under a location' })
  .validator(z.object({ activityIds: z.array(id).min(1).max(100), locationRecordId: id.optional(), newLocation: newLocationSchema.optional() }))
  .handler(async ({ data, context }) => assignActivityToLocation(data.activityIds, { id: data.locationRecordId, create: data.newLocation }, context.user));

export const setTreatmentPoint = signedInFn({ method: 'POST', description: 'Corrects what Pestec should treat at one logged pin (whoever logged it, or a supervisor)' })
  .validator(z.object({ activityId: id, treatmentPoint: z.enum(TREATMENT_POINTS) }))
  .handler(async ({ data, context }) => {
    const [[spot], supervisor] = await Promise.all([loadReviewSpots({ ids: [data.activityId] }), isSupervisor(context.user.email)]);
    if (!spot) throw new ZiteError('NOT_FOUND', 'That activity no longer exists. Refresh the page and try again.');
    if (spot.state === 'sent') throw new ZiteError('CONFLICT', 'Pestec already has this activity, so it can’t be changed.');
    if (isOtherPestsOnly(spot)) throw new ZiteError('BAD_REQUEST', 'Pestec only treats rats, and none were logged here. Add a sign of rats first.');
    if (!canChangeTreatment(spot, { id: context.user.id, isSupervisor: supervisor })) {
      throw new ZiteError('FORBIDDEN', 'Only the technician who logged this activity, or a supervisor, can change it.');
    }
    await zite.activityAreas.update({ id: data.activityId, record: { treatmentPoint: data.treatmentPoint, ...(!archiveTablesOn() && data.treatmentPoint !== spot.treatmentPoint ? { treatmentSite: [] } : {}) } });
  });

export const editLoggedActivity = signedInFn({ method: 'POST', description: 'Corrects the signs, exact spot, note and photos of activity that is on no baiting request, and keeps the old answers (whoever logged it, or a supervisor)' })
  .validator(z.object({
    activityId: id,
    seen: z.number().int().min(0),
    signs: z.array(z.enum(ACTIVITY_SIGNS)).max(ACTIVITY_SIGNS.length),
    signLevels: z.record(z.string().max(40), z.enum(SIGN_LEVELS)),
    exactSpot: z.string().trim().max(320),
    details: z.string().trim().max(10_000),
    photos: z.array(z.object({ url: z.string().url().refine(isOurUpload, NOT_OUR_UPLOAD), filename: z.string().min(1) })).max(10),
  }))
  .handler(async ({ data, context }) => saveLoggedActivity(data, context.user));

export const setInspectionNumber = signedInFn({ method: 'POST', description: 'Saves the number an inspection has in the separate inspections database (whoever made the visit, or a supervisor)' })
  .validator(z.object({ inspectionId: id, externalNumber: z.string().trim().max(60) }))
  .handler(async ({ data, context }) => saveInspectionNumber(data.inspectionId, data.externalNumber, { id: context.user.id, isSupervisor: await isSupervisor(context.user.email) }));

export const suggestComplaintLocations = signedInFn({ method: 'GET', description: 'Suggests which location a complaint belongs to' })
  .validator(z.object({ complaintId: id }))
  .handler(async ({ data, context }) => {
    const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.complaintId }));
    return suggestForComplaint(complaint);
  });

export const linkComplaintLocation = signedInFn({ method: 'POST', description: 'Links a complaint to a location staff confirmed, or creates one for it' })
  .validator(z.object({ complaintId: id, locationRecordId: id.optional() }))
  .handler(async ({ data, context }) => {
    const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.complaintId }));
    const { canEdit } = await complaintAccess(context.user, complaint);
    if (!canEdit) throw new ZiteError('FORBIDDEN', 'Only the assigned inspector or a supervisor can change this complaint.');
    if (!data.locationRecordId) return createLocationForComplaint(complaint, context.user);
    const location = await resolveLocation(data.locationRecordId);
    if (!location || location.archived) throw new ZiteError('NOT_FOUND', 'That location is no longer available. Refresh the page and try again.');
    await linkComplaintToLocation(complaint, location);
  });
