import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from './db.server';
import { checkAreaEdit, withEditHistory } from './activity-area-save.server';
import { complaintAccess, loadVisibleComplaint } from './access.server';
import { autoLinkComplaint, saveAreaAtItsPlace } from './locations.server';
import { signLevelFields, signLevelsInput } from './sign-levels.server';
import { pesticideLines } from './pesticide.server';
import { isOurUpload, NOT_OUR_UPLOAD } from './attachments';
import { movedOutsideSf, OUTSIDE_SF } from './sf-bounds';
import { toActivityView, toComplaintSummary } from './reports.server';
import { isComplaintDay } from './complaint-day';
import { duplicate311CaseNumberMessage, find311CaseNumberConflict, is311CaseNumberChange, keep311CaseNumber } from './complaint-case-number.server';
import {
  ACTIVITY_LEVELS,
  ACTIVITY_SIGNS,
  COMPLAINT_TYPES,
  LOCATION_TYPES,
  METHODS_RECEIVED,
  activityLocationType,
  geocodeStatusForCoords,
} from './case-file-logic';

const SAFE_COMPLAINT_FIELDS = [
  'complaintId', '_311CaseNumber', 'locationId', 'dateReceived', 'locationType',
  'address', 'crossStreet', 'unitNumber', 'blockLot', 'zipCode', 'latitude', 'longitude',
  'complaintType', 'methodReceived', 'facilityName', 'facilityWebsite', 'facilityOwnership',
  'facilityContactName', 'facilityContactPhone', 'facilityContactEmail', 'assignedProgram',
  'assignedInspector', 'dateAssigned', 'complaintDetails', 'status', 'dateClosed',
  'geocodeStatus', 'sourceDocuments', 'archived', 'createdAt', 'censusTract', 'locationRecord',
] as const;

const attachmentSchema = z.array(z.object({
  url: z.string().url(),
  filename: z.string().min(1),
})).max(10);

const editComplaintSchema = z.object({
  id: z.string().min(1),
  caseNumber: z.string().max(120).optional(),
  locationId: z.string().max(80).optional(),
  dateReceived: z.string().max(20).optional(),
  locationType: z.enum(LOCATION_TYPES),
  complaintType: z.enum(['', ...COMPLAINT_TYPES]).optional(),
  methodReceived: z.enum(['', ...METHODS_RECEIVED]).optional(),
  address: z.string().trim().min(1, 'Enter an address or intersection.').max(300),
  crossStreet: z.string().max(200).optional(),
  unitNumber: z.string().max(60).optional(),
  blockLot: z.string().max(60).optional(),
  zipCode: z.string().max(20).optional(),
  censusTract: z.string().max(40).optional(),
  latitude: z.number().finite().nullable().optional(),
  longitude: z.number().finite().nullable().optional(),
  facilityName: z.string().max(200).optional(),
  facilityWebsite: z.string().url().or(z.literal('')).optional(),
  facilityOwnership: z.string().max(200).optional(),
  facilityContactName: z.string().max(200).optional(),
  facilityContactPhone: z.string().max(120).optional(),
  facilityContactEmail: z.string().email().or(z.literal('')).optional(),
  complaintDetails: z.string().trim().min(1, 'Enter complaint details.').max(20_000),
});

export const editComplaintDetails = signedInFn({
  method: 'POST',
  description: 'Edits non-PII complaint details and map pin coordinates (assigned inspector or supervisor only)',
})
  .validator(editComplaintSchema)
  .handler(async ({ data, context }) => {
    const existing = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.id }));
    const { canEdit } = await complaintAccess(context.user, existing);
    if (!canEdit) {
      throw new ZiteError(
        'FORBIDDEN',
        existing.archived
          ? 'Restore this complaint before editing it.'
          : 'Only the assigned inspector or a supervisor can edit this complaint.',
      );
    }

    // A date saved earlier stays as it is, so it can't block another change.
    const dateReceived = data.dateReceived?.trim();
    if (dateReceived && dateReceived !== existing.dateReceived && !isComplaintDay(dateReceived)) {
      throw new ZiteError('BAD_REQUEST', 'Enter a date like 12/26/2026.');
    }

    const lat = data.latitude ?? null;
    const lng = data.longitude ?? null;
    if (movedOutsideSf({ latitude: existing.latitude ?? null, longitude: existing.longitude ?? null }, { latitude: lat, longitude: lng })) throw new ZiteError('BAD_REQUEST', OUTSIDE_SF);
    const geocodeStatus = geocodeStatusForCoords(lat, lng);
    const caseNumber = data.caseNumber?.trim() || '';
    const newCaseNumber = is311CaseNumberChange(caseNumber, existing._311CaseNumber);
    if (newCaseNumber && await find311CaseNumberConflict(caseNumber, data.id)) {
      throw new ZiteError('CONFLICT', duplicate311CaseNumberMessage(caseNumber));
    }

    await zite.complaints.update({
      id: data.id,
      record: {
        _311CaseNumber: data.caseNumber?.trim() || null,
        locationId: data.locationId?.trim() || null,
        dateReceived: data.dateReceived?.trim() || null,
        locationType: data.locationType,
        complaintType: data.complaintType ? data.complaintType : null,
        methodReceived: data.methodReceived ? data.methodReceived : null,
        address: data.address.trim(),
        crossStreet: data.crossStreet?.trim() || null,
        unitNumber: data.unitNumber?.trim() || null,
        blockLot: data.blockLot?.trim() || null,
        zipCode: data.zipCode?.trim() || null,
        censusTract: data.censusTract?.trim() || null,
        latitude: lat,
        longitude: lng,
        geocodeStatus,
        facilityName: data.facilityName?.trim() || null,
        facilityWebsite: data.facilityWebsite?.trim() || null,
        facilityOwnership: data.facilityOwnership?.trim() || null,
        facilityContactName: data.facilityContactName?.trim() || null,
        facilityContactPhone: data.facilityContactPhone?.trim() || null,
        facilityContactEmail: data.facilityContactEmail?.trim() || null,
        complaintDetails: data.complaintDetails.trim(),
      },
    });
    const keptCaseNumber = !newCaseNumber || await keep311CaseNumber(data.id, caseNumber, existing._311CaseNumber);

    const updated = await zite.complaints.findOne({ id: data.id, fields: [...SAFE_COMPLAINT_FIELDS] });
    if (!updated) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    await autoLinkComplaint(updated);
    if (!keptCaseNumber) throw new ZiteError('CONFLICT', `${duplicate311CaseNumberMessage(caseNumber)} Your other changes were saved.`);
    return toComplaintSummary(updated);
  });

const saveActivityAreaSchema = z.object({
  complaintId: z.string().min(1),
  areaId: z.string().min(1),
  seen: z.number().int().min(0).optional(),
  location: z.string().trim().min(1, 'Enter the activity location.').max(300),
  crossStreet: z.string().max(200).optional(),
  locationType: z.enum(LOCATION_TYPES),
  zipCode: z.string().max(20).optional(),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  signsObserved: z.array(z.enum(ACTIVITY_SIGNS)),
  signLevels: signLevelsInput,
  activityLevel: z.enum(ACTIVITY_LEVELS).nullable(),
  exactSpot: z.string().trim().max(320).optional(),
  details: z.string().max(10_000).optional(),
  photos: attachmentSchema.default([]),
});

export const saveActivityArea = signedInFn({
  method: 'POST',
  description: 'Updates logged activity that is not on a past baiting request',
})
  .validator(saveActivityAreaSchema)
  .handler(async ({ data, context }) => {
    const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.complaintId }));
    if (complaint.archived) {
      throw new ZiteError('BAD_REQUEST', 'Restore this complaint before editing activity.');
    }
    const { canEdit } = await complaintAccess(context.user, complaint);
    if (!canEdit) {
      throw new ZiteError('FORBIDDEN', 'Only the assigned inspector or a supervisor can edit activity on this complaint.');
    }

    const record = {
      location: data.location.trim(),
      crossStreet: data.crossStreet?.trim() || null,
      // Pages opened before the choices were narrowed can still send "City Owned Property".
      locationType: activityLocationType(data.locationType),
      zipCode: data.zipCode?.trim() || complaint.zipCode || null,
      latitude: data.latitude,
      longitude: data.longitude,
      signsObserved: data.signsObserved,
      ...signLevelFields({ signs: data.signsObserved, signLevels: data.signLevels, activityLevel: data.activityLevel }),
      // Pages opened before this field existed don't send it.
      ...(data.exactSpot === undefined ? {} : { exactSpot: data.exactSpot || null }),
      details: data.details?.trim() || null,
      photos: data.photos,
    };

    const existingArea = await zite.activityAreas.findOne({ id: data.areaId });
    const linkedIds = [existingArea?.complaint ?? []].flat();
    if (!existingArea || !linkedIds.includes(complaint.id)) {
      throw new ZiteError('NOT_FOUND', 'Activity not found on this complaint.');
    }
    if (movedOutsideSf({ latitude: existingArea.latitude ?? null, longitude: existingArea.longitude ?? null }, data)) throw new ZiteError('BAD_REQUEST', OUTSIDE_SF);
    // Photos already on the activity can stay, wherever they are.
    const kept = new Set((existingArea.photos ?? []).map(photo => photo.url));
    if (data.photos.some(photo => !kept.has(photo.url) && !isOurUpload(photo.url))) throw new ZiteError('BAD_REQUEST', NOT_OUR_UPLOAD);
    // Deleted requests can leave their ids behind, so check that one still exists.
    const requests = await Promise.all([existingArea.sewerBaitingRequests ?? []].flat().map(id => zite.sewerBaitingRequests.findOne({ id })));
    if (requests.some(Boolean)) {
      throw new ZiteError('CONFLICT', 'This activity is already on a baiting request, so it can\'t be changed. Log new activity instead.');
    }
    const by = { name: context.user.name?.trim() || context.user.email, at: new Date().toISOString() };
    const movedTo = await saveAreaAtItsPlace(existingArea, withEditHistory(existingArea, checkAreaEdit(existingArea, record, data.seen), by), context.user);
    const refreshed = await zite.activityAreas.findOne({ id: data.areaId });
    if (!refreshed) throw new ZiteError('NOT_FOUND', 'Activity not found.');
    return { ...toActivityView(refreshed, (await pesticideLines([refreshed.id])).get(refreshed.id)), movedTo };
  });
