import { saveActivity } from './activity.server';
import { APP_ID } from './app-id';
import { loadAreaStates } from './activity-state.server';
import { supportByActivity } from './source-request';
import { loadSupportLinks } from './support-links.server';
import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite, type ComplaintsRecordType } from './db.server';
import { LIFE_STAGES, PESTICIDE_UNITS, REPORT_TYPES, STANDING_WATER } from './pest-details';
import { pesticideLines } from './pesticide.server';
import { openTestReportForm, sendRequestToPestec, toActivityView, toComplaintSummary, toNoteView, toRequestView } from './reports.server';
import { refuseRetiredPestecAction } from './retired-workflows.server';
import { signLevelFields, signLevelsInput } from './sign-levels.server';
import { loadStaffPestecResponses } from './pestec-staff.server';
import { loadQueuePestecSummaries } from './queue-pestec.server';
import { isAllowedPestecRecipient, RECIPIENT_RULE } from './pestec-recipients';
import { complaintAccess, isSupervisor, loadVisibleComplaint, requireSupervisor, requireTeamMember } from './access.server';
import { isOurUpload, NOT_OUR_UPLOAD } from './attachments';
import { RELATED_LIMIT } from './case-file-logic';
import { findQueuePage, PAGE_SIZE, QUEUE_STATUS_OPTIONS } from './complaint-list.server';
import { complaintDay, complaintDayOrBlank } from './complaint-day';
import { sfToday, statusChange } from './complaint-status.server';
import {
  BULK_CLOSE_MAX,
  BULK_REASSIGN_MAX,
  dedupeComplaintIds,
  planBulkReassign,
  QUEUE_DATE_RANGES,
  QUEUE_LEGACY_SORTS,
  QUEUE_SORT_DIRS,
  QUEUE_SORT_FIELDS,
} from './queue-triage';
import {
  existingInspectionOutcome,
  findExistingRecordIdBySubmissionKey,
  runIdempotentSubmission,
  submissionKeySchema,
  type InspectionSubmissionOutcome,
} from './offline-sync.server';
import { linkOrphanedBaitingRequests } from './baiting.server';
import { TREATMENT_POINTS } from './locations';
import { newLocationSchema } from './locations.schema';
import { activityLocations, autoLinkComplaint, resolveLocation, toLocationSummary } from './locations.server';
import { resolveSfLocation } from './sf-location.server';
import { bulkCloseComplaintsServer, saveInitialNotes } from './complaints-csv.server';
import { MAX_NOTE_LENGTH } from './note-timeline';
import { duplicate311CaseNumberMessage, find311CaseNumberConflict } from './complaint-case-number.server';

const complaintFields = ['complaintId', '_311CaseNumber', 'locationId', 'dateReceived', 'locationType', 'address', 'crossStreet', 'unitNumber', 'blockLot', 'zipCode', 'latitude', 'longitude', 'complaintType', 'methodReceived', 'facilityName', 'facilityWebsite', 'facilityOwnership', 'facilityContactName', 'facilityContactPhone', 'facilityContactEmail', 'assignedProgram', 'assignedInspector', 'dateAssigned', 'complaintDetails', 'status', 'dateClosed', 'geocodeStatus', 'sourceDocuments', 'archived', 'createdAt', 'censusTract', 'locationRecord'] as const;
const clientComplaint = (record: ComplaintsRecordType) => {
  const summary = toComplaintSummary(record);
  return { ...summary, sourceDocuments: (record.sourceDocuments ?? []).map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment' })) };
};

export const getMyAccess = signedInFn({ method: 'GET', description: 'Says whether the signed-in staff member is a supervisor' })
  .handler(async ({ context }) => ({ isSupervisor: await isSupervisor(context.user.email) }));

export const listComplaints = signedInFn({ method: 'GET', description: 'Searches, filters and pages the complaint queue' })
  .validator(z.object({
    page: z.number().int().min(0).max(10_000).default(0),
    who: z.enum(['mine', 'all']).default('mine'),
    q: z.string().max(100).default(''),
    status: z.enum(QUEUE_STATUS_OPTIONS).default('Active'),
    sort: z.enum(QUEUE_LEGACY_SORTS).default('newest'),
    sortBy: z.enum(QUEUE_SORT_FIELDS).optional(),
    sortDir: z.enum(QUEUE_SORT_DIRS).optional(),
    inspectorId: z.string().trim().max(80).optional(),
    dateRange: z.enum(QUEUE_DATE_RANGES).optional(),
    needsPinOnly: z.boolean().optional(),
  }))
  .handler(async ({ data, context }) => {
    // Only supervisors see archived complaints (spec section 2).
    if (data.status === 'Archived') await requireSupervisor(context.user, 'see archived complaints');
    const { ids, total, page } = await findQueuePage({ ...data, userId: context.user.id });
    if (!ids.length) return { records: [], total, page, pageSize: PAGE_SIZE };
    const [found, pestec] = await Promise.all([
      zite.complaints.findAll({ filters: { id: { in: ids } }, fields: [...complaintFields], limit: PAGE_SIZE }),
      loadQueuePestecSummaries(ids),
    ]);
    const byId = new Map(found.records.map(record => [record.id, record]));
    const records = ids.flatMap(id => {
      const record = byId.get(id);
      return record ? [{ ...clientComplaint(record), pestec: pestec.get(id) ?? null }] : [];
    });
    return { records, total, page, pageSize: PAGE_SIZE };
  });

export const getComplaintDetails = signedInFn({ method: 'GET', description: 'Loads a complaint, its notes, and technician inspection activity' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const [found, notes, areas, requests] = await Promise.all([
      zite.complaints.findOne({ id: data.id, fields: [...complaintFields] }),
      zite.complaintNotes.findAll({ filters: { complaint: data.id }, limit: RELATED_LIMIT + 1, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.activityAreas.findAll({ filters: { complaint: data.id }, limit: RELATED_LIMIT + 1, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.sewerBaitingRequests.findAll({ filters: { complaint: data.id }, limit: RELATED_LIMIT + 1, sort: [{ field: 'createdAt', direction: 'desc' }] }),
    ]);
    const complaint = await loadVisibleComplaint(context.user, found);
    // One more than is shown was read, so the page knows when it leaves something out.
    const capped = { notes: notes.records.length > RELATED_LIMIT, activity: areas.records.length > RELATED_LIMIT, requests: requests.records.length > RELATED_LIMIT };
    for (const list of [notes, areas, requests]) list.records.length = Math.min(list.records.length, RELATED_LIMIT);
    const locationId = [complaint.locationRecord ?? []].flat()[0];
    const [location, pestecVisits, access, links, pesticides, areaState, areaLocations] = await Promise.all([
      locationId ? resolveLocation(locationId) : null,
      loadStaffPestecResponses(requests.records.map(request => request.id)),
      complaintAccess(context.user, complaint),
      loadSupportLinks(areas.records.map(area => area.id)),
      pesticideLines(areas.records.map(area => area.id)),
      loadAreaStates(areas.records, requests.records),
      activityLocations(areas.records.map(area => area.id)),
    ]);
    const support = supportByActivity(links);
    return {
      access,
      capped,
      complaint: clientComplaint(complaint),
      location: location ? toLocationSummary(location) : null,
      notes: notes.records.map(toNoteView),
      activityAreas: areas.records.map(area => ({ ...toActivityView(area, pesticides.get(area.id)), state: areaState(area), locationRecordId: areaLocations.get(area.id) ?? '', coveredBy: support.get(area.id)?.coveredBy ?? null })),
      requests: requests.records.map(request => ({
        ...toRequestView(request),
        pestecVisits: pestecVisits.filter(visit => visit.requestId === request.id),
        hasLoggedActivity: areas.records.some(area => area.groupKey && !area.noActivityObserved && [area.sewerBaitingRequests ?? []].flat().includes(request.id)),
      })),
    };
  });

export const listTechnicians = signedInFn({ method: 'GET', description: 'Lists staff members who can be assigned to a complaint' })
  .handler(async () => {
    const { records } = await zite.auth.findAllUsers({ appIds: [APP_ID], limit: 200, sort: [{ field: 'name', direction: 'asc' }] });
    return records.map(user => ({ id: user.id, name: user.name, email: user.email }));
  });

const attachmentSchema = z.array(z.object({ url: z.string().url().refine(isOurUpload, NOT_OUR_UPLOAD), filename: z.string().min(1) })).optional();
const initialNoteSchema = z.object({
  noteDate: z.string().max(20),
  note: z.string().trim().min(1).max(MAX_NOTE_LENGTH),
});
const complaintInput = z.object({
  complaintId: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/),
  caseNumber: z.string().optional(),
  dateReceived: complaintDayOrBlank.optional(),
  dateClosed: complaintDayOrBlank.optional(),
  locationType: z.enum(['', 'Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other']).optional(),
  complaintType: z.enum(['', 'Rats', 'Mice', 'Other pest']).optional(),
  methodReceived: z.enum(['311', 'Phone', 'Email', 'Walk-in', 'Referral']).optional(),
  address: z.string().trim().min(1),
  locationId: z.string().optional(),
  crossStreet: z.string().optional(),
  unitNumber: z.string().optional(),
  blockLot: z.string().optional(),
  zipCode: z.string().optional(),
  censusTract: z.string().optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  facilityName: z.string().optional(),
  facilityWebsite: z.string().url().or(z.literal('')).optional(),
  facilityOwnership: z.string().optional(),
  facilityContactName: z.string().optional(),
  facilityContactPhone: z.string().optional(),
  facilityContactEmail: z.string().email().or(z.literal('')).optional(),
  complaintDetails: z.string().trim().min(1),
  sourceDocuments: attachmentSchema,
  initialNotes: z.array(initialNoteSchema).max(200).optional(),
  // Required by the spec; the form defaults it to the person creating the complaint.
  assignedInspectorId: z.string().min(1).optional(),
});

const complaintTypeValue = {
  Rats: 'Animals and Pests / Rats', Mice: 'Animals and Pests / Mice', 'Other pest': 'Animals and Pests / Other',
} as const;

const duplicateIdMessage = (complaintId: string) => `Complaint ID ${complaintId} is already used by another complaint.`;

/** Ids of every complaint holding this Complaint ID, ignoring case and spaces, oldest first. */
const complaintsWithId = async (complaintId: string) => {
  const { rows } = await zite.sql({
    query: `SELECT id FROM "Complaints" WHERE UPPER(TRIM("complaintId")) = UPPER($1) ORDER BY created_at, id`,
    params: [complaintId],
  });
  return rows.map(row => String(row.id));
};

export const createComplaint = signedInFn({ method: 'POST', description: 'Creates an HHP complaint report without complainant identity fields' })
  .validator(complaintInput)
  .handler(async ({ data, context }) => {
    // IDs are typed by staff, so check case-insensitively across every complaint, archived ones included.
    const holders = await complaintsWithId(data.complaintId);
    if (holders.length) throw new ZiteError('CONFLICT', duplicateIdMessage(data.complaintId));
    const caseNumber = data.caseNumber?.trim() || '';
    if (await find311CaseNumberConflict(caseNumber)) {
      throw new ZiteError('CONFLICT', duplicate311CaseNumberMessage(caseNumber));
    }
    const inspectorId = data.assignedInspectorId ?? context.user.id;
    if (inspectorId !== context.user.id) await requireTeamMember(inspectorId);
    const dateClosed = data.dateClosed?.trim() || null;
    const initialStatus = dateClosed ? 'Closed' : 'Open';
    const dateReceived = data.dateReceived?.trim() || null;
    // PDF intake and typed addresses arrive without a pin, so fill in what the map picker would have.
    const location = await resolveSfLocation({
      address: data.address,
      crossStreet: data.crossStreet,
      zipCode: data.zipCode,
      blockLot: data.blockLot,
      latitude: data.latitude,
      longitude: data.longitude,
    }).catch(() => null);
    const latitude = data.latitude ?? location?.latitude ?? null;
    const longitude = data.longitude ?? location?.longitude ?? null;
    const created = await zite.complaints.create({
      record: {
        complaintId: data.complaintId,
        _311CaseNumber: data.caseNumber?.trim() || null,
        locationId: data.locationId?.trim() || null,
        dateReceived,
        dateClosed,
        locationType: data.locationType || null,
        address: data.address.trim(),
        crossStreet: data.crossStreet?.trim() || location?.crossStreet || null,
        unitNumber: data.unitNumber?.trim() || null,
        blockLot: data.blockLot?.trim() || location?.blockLot || null,
        censusTract: data.censusTract?.trim() || null,
        zipCode: data.zipCode?.trim() || location?.zipCode || null,
        latitude,
        longitude,
        complaintType: data.complaintType ? complaintTypeValue[data.complaintType] : null,
        methodReceived: data.methodReceived ?? null,
        facilityName: data.facilityName?.trim() || null,
        facilityWebsite: data.facilityWebsite?.trim() || null,
        facilityOwnership: data.facilityOwnership?.trim() || null,
        facilityContactName: data.facilityContactName?.trim() || null,
        facilityContactPhone: data.facilityContactPhone?.trim() || null,
        facilityContactEmail: data.facilityContactEmail?.trim() || null,
        assignedProgram: 'Healthy Housing and Vector Control',
        assignedInspector: [inspectorId],
        dateAssigned: sfToday(),
        complaintDetails: data.complaintDetails.trim(),
        status: initialStatus,
        geocodeStatus: latitude !== null && longitude !== null ? 'Mapped' : 'Needs Pin',
        sourceDocuments: data.sourceDocuments ?? [],
        archived: false,
      },
    });
    // Catch a matching 311 Case # created after the pre-save check; remove this new duplicate.
    if (caseNumber && await find311CaseNumberConflict(caseNumber, created.id)) {
      await zite.complaints.delete({ id: created.id });
      throw new ZiteError('CONFLICT', duplicate311CaseNumberMessage(caseNumber));
    }
    // Zite fields can't be made unique, so two saves of the same new ID can both pass the check above.
    // The earliest complaint keeps the ID; a later one removes itself, so exactly one survives.
    const owners = await complaintsWithId(data.complaintId);
    if (owners.length > 1 && owners[0] !== created.id && owners.includes(created.id)) {
      await zite.complaints.delete({ id: created.id });
      throw new ZiteError('CONFLICT', duplicateIdMessage(data.complaintId));
    }
    await saveInitialNotes(created.id, (data.initialNotes ?? []).map(note => ({
      noteDate: note.noteDate.trim() || dateReceived || sfToday(),
      note: note.note,
      author: [context.user.id],
    })));
    await linkOrphanedBaitingRequests(data.complaintId, created.id).catch(err =>
      console.warn('Could not auto-link orphaned baiting requests.', err),
    );
    await autoLinkComplaint(created);
    return clientComplaint(created);
  });

const statusSchema = z.enum(['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed']);
const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const updateComplaint = signedInFn({ method: 'POST', description: 'Updates complaint assignment and review status' })
  .validator(z.object({ id: z.string(), status: statusSchema.optional(), assignedInspectorId: z.string().min(1).optional(), dateAssigned: complaintDay.nullable().optional(), dateClosed: complaintDay.nullable().optional() }))
  .handler(async ({ data, context }) => {
    const existing = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.id }));
    const { canEdit } = await complaintAccess(context.user, existing);
    if (!canEdit) {
      throw new ZiteError('FORBIDDEN', existing.archived
        ? 'Restore this complaint before changing it.'
        : 'Only the assigned inspector or a supervisor can change this complaint.');
    }
    const record: Record<string, unknown> = {};
    if (data.status !== undefined && data.status !== existing.status) Object.assign(record, statusChange(data.status, existing.dateClosed));
    if (data.assignedInspectorId !== undefined) {
      await requireTeamMember(data.assignedInspectorId);
      record.assignedInspector = [data.assignedInspectorId];
      if (data.dateAssigned === undefined && !isSameInspector(existing.assignedInspector, data.assignedInspectorId)) record.dateAssigned = sfToday();
    }
    if (data.dateAssigned !== undefined) record.dateAssigned = data.dateAssigned || null;
    if (data.dateClosed !== undefined) {
      if ((record.status ?? existing.status) !== 'Closed') throw new ZiteError('BAD_REQUEST', 'Set the status to Closed before entering a date closed.');
      record.dateClosed = data.dateClosed || sfToday();
    }
    if (!Object.keys(record).length) return clientComplaint(existing as ComplaintsRecordType);
    await zite.complaints.update({ id: data.id, record });
    const updated = await zite.complaints.findOne({ id: data.id, fields: [...complaintFields] });
    if (!updated) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    return clientComplaint(updated);
  });

const isSameInspector = (current: string | string[] | null | undefined, next: string) => [current ?? []].flat().includes(next);

export const bulkReassignComplaints = signedInFn({
  method: 'POST',
  description: 'Bulk reassigns active complaints to a team inspector (supervisors only)',
})
  .validator(z.object({
    complaintIds: z.array(z.string().trim().min(1)).min(1).max(BULK_REASSIGN_MAX),
    assignedInspectorId: z.string().trim().min(1),
  }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'bulk reassign complaints');
    await requireTeamMember(data.assignedInspectorId);
    const uniqueIds = dedupeComplaintIds(data.complaintIds);
    if (!uniqueIds.length) return { updatedCount: 0, skippedArchivedCount: 0 };

    const { records } = await zite.complaints.findAll({
      filters: { id: { in: uniqueIds } },
      fields: ['archived', 'assignedInspector'],
      limit: uniqueIds.length,
    });
    const plan = planBulkReassign(uniqueIds, records, data.assignedInspectorId, sfToday());

    for (let index = 0; index < plan.idsToUpdate.length; index += 10) {
      const batch = plan.idsToUpdate.slice(index, index + 10);
      await Promise.all(batch.map(id => zite.complaints.update({ id, record: plan.patch })));
    }

    return {
      updatedCount: plan.idsToUpdate.length,
      skippedArchivedCount: plan.skippedArchivedIds.length,
    };
  });

export const bulkCloseComplaints = signedInFn({
  method: 'POST',
  description: 'Marks selected complaints Closed (supervisors: any active; technicians: own assigned active)',
})
  .validator(z.object({
    complaintIds: z.array(z.string().trim().min(1)).min(1).max(BULK_CLOSE_MAX),
  }))
  .handler(async ({ data, context }) => bulkCloseComplaintsServer(context.user, data.complaintIds));

export const archiveComplaint = signedInFn({ method: 'POST', description: 'Archives a complaint while preserving its inspection history (supervisors only)' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'archive complaints');
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    await zite.complaints.update({ id: data.id, record: { archived: true, archivedAt: new Date().toISOString(), archivedBy: [context.user.id] } });
  });

export const restoreComplaint = signedInFn({ method: 'POST', description: 'Restores an archived complaint to the active queue (supervisors only)' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'restore complaints');
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    await zite.complaints.update({ id: data.id, record: { archived: false, archivedAt: null, archivedBy: null } });
  });

export const addComplaintNote = signedInFn({ method: 'POST', description: 'Adds an internal field note to a complaint report' })
  .validator(z.object({
    complaintId: z.string(),
    note: z.string().trim().min(1).max(MAX_NOTE_LENGTH),
    noteDate: dayString.optional(),
    submissionKey: submissionKeySchema.optional(),
  }))
  .handler(async ({ data, context }) => {
    const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.complaintId }));
    if (complaint.archived) throw new ZiteError('BAD_REQUEST', 'Restore this complaint before adding notes.');
    const submissionKey = data.submissionKey?.trim() || undefined;
    const { result, deduplicated } = await runIdempotentSubmission({
      submissionKey,
      findExisting: async key => {
        const existingId = await findExistingRecordIdBySubmissionKey('ComplaintNotes', key);
        if (!existingId) return null;
        const existing = await zite.complaintNotes.findOne({ id: existingId });
        return existing ? toNoteView(existing) : null;
      },
      createNew: async () => {
        // Matching on the key means two tries at the same moment still save one note.
        const { records: [created] } = await zite.complaintNotes.bulkCreate({
          records: [{
            noteDate: data.noteDate ?? sfToday(),
            note: data.note,
            complaint: [complaint.id],
            author: [context.user.id],
            noteType: 'Field Note',
            submissionKey: submissionKey ?? crypto.randomUUID(),
          }],
          matchOn: ['submissionKey'],
        });
        if (!created) throw new ZiteError('CONFLICT', 'The note could not be saved. Try again.');
        return toNoteView(created);
      },
    });
    return { note: result, deduplicated };
  });

const areaSignsEnum = z.enum(['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other']);
const activityAreaLocationTypeEnum = z.enum(['Residential', 'Business', 'Park', 'Street / Sidewalk', 'Other']);
const activityAreaInput = z.object({
  complaintId: z.string().min(1).optional(),
  submissionKey: submissionKeySchema.optional(),
  groupKey: submissionKeySchema.optional(),
  loggedAt: z.string().datetime().optional(),
  noActivityObserved: z.boolean().optional(),
  location: z.string().trim().min(1, 'Drop a pin or enter the location.').max(300),
  crossStreet: z.string().trim().max(200).optional(),
  zipCode: z.string().trim().max(20).optional(),
  locationType: activityAreaLocationTypeEnum.nullable().optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  dateObserved: dayString.optional(),
  activityObservedAt: z.string().datetime().optional(),
  signsObserved: z.array(areaSignsEnum), signLevels: signLevelsInput,
  activityLevel: z.enum(['Low', 'Moderate', 'High']).nullable().optional(),
  // Phones with the older form still send Mice.
  pestsObserved: z.array(z.enum(['Rats', 'Mice', 'Cockroaches', 'Mosquitoes', 'Other pest'])).optional(),
  mosquitoReportType: z.enum(REPORT_TYPES).optional(),
  mosquitoObservedAt: z.string().datetime().optional(),
  mosquitoStandingWater: z.enum(STANDING_WATER).optional(),
  standingWaterSource: z.string().trim().max(300).optional(),
  mosquitoLifeStage: z.array(z.enum(LIFE_STAGES)).optional(),
  mosquitoLevel: z.enum(['Low', 'Moderate', 'High']).optional(),
  pesticideProduct: z.string().trim().max(200).optional(),
  pesticideAmount: z.number().positive().max(99999.99).optional(),
  pesticideUnit: z.enum(PESTICIDE_UNITS).optional(),
  pesticides: z.array(z.object({
    product: z.string().trim().min(1).max(200), registration: z.string().trim().max(60),
    amount: z.number().positive().max(99999.99), unit: z.enum(PESTICIDE_UNITS),
  })).max(10).optional(),
  pesticideAppliedAt: z.string().datetime().optional(),
  cockroachLocation: z.string().trim().max(300).optional(),
  otherPest: z.string().trim().max(200).optional(),
  cockroachesInCatchBasin: z.boolean().optional(),
  mosquitoLarvaeInCatchBasin: z.boolean().optional(),
  foodAndGarbageSources: z.string().max(5000).optional(),
  harborageSitesObserved: z.string().max(5000).optional(),
  treeWellsWithActivity: z.number().int().min(0).max(999).nullable().optional(),
  catchBasinsWithActivity: z.number().int().min(0).max(999).nullable().optional(),
  details: z.string().trim().max(5000).optional(),
  photos: attachmentSchema,
  photoExif: z.array(z.object({
    photoUrl: z.string().url().refine(isOurUpload, NOT_OUR_UPLOAD),
    filename: z.string().trim().min(1).max(255),
    metadata: z.record(z.string(), z.unknown()),
  })).max(10).optional(),
  treatmentPoint: z.enum(TREATMENT_POINTS).optional(),
  // The side of the street, then up to 200 characters.
  /** Every corner and side, plus a 200 character description. */
  exactSpot: z.string().trim().max(320).optional(),
  photoSkipped: z.boolean().optional(),
  locationRecordId: z.string().min(1).max(64).optional(),
  newLocation: newLocationSchema.optional(),
}).refine(
  // Items queued by the older version have no group and may have no pin.
  value => !value.groupKey || value.noActivityObserved || (value.latitude !== undefined && value.longitude !== undefined),
  { message: 'Drop a pin on the map or use your location.', path: ['latitude'] },
);

export const addActivityArea = signedInFn({ method: 'POST', description: 'Saves one logged activity pin. Never emails Pestec.' })
  .validator(activityAreaInput)
  .handler(async ({ data, context }) => saveActivity({ ...data, submissionKey: data.submissionKey ?? crypto.randomUUID() }, context.user));

const inspectionInput = z.object({
  complaintId: z.string(), submissionKey: submissionKeySchema.optional(), existingActivityAreaId: z.string().min(1).optional(), dateObserved: z.string().min(1), location: z.string().min(1),
  crossStreet: z.string().optional(), zipCode: z.string().optional(), latitude: z.number().finite().optional(), longitude: z.number().finite().optional(),
  noActivityObserved: z.boolean(), pestsObserved: z.array(z.enum(['Rats', 'Mice', 'Cockroaches', 'Other pest'])),
  signsObserved: z.array(areaSignsEnum), signLevels: signLevelsInput,
  otherActivity: z.string().optional(), activityLevel: z.enum(['Low', 'Moderate', 'High']).nullable().optional(),
  treeWellsWithActivity: z.number().int().min(0).nullable().optional(), catchBasinsWithActivity: z.number().int().min(0).nullable().optional(),
  foodAndGarbageSources: z.string().optional(), harborageSitesObserved: z.string().optional(), additionalInformation: z.string().optional(),
  photosOrMaps: attachmentSchema,
  sendToPestec: z.boolean().default(true),
});

/**
 * Kept for reports that phones queued offline before activity logging replaced inspections. Saves the
 * activity only: `sendToPestec` is ignored, because a supervisor now sends every baiting request.
 */
export const createInspectionReport = signedInFn({ method: 'POST', description: 'Saves a field report queued by an older version as logged activity. Never emails Pestec.' })
  .validator(inspectionInput)
  .handler(async ({ data, context }): Promise<InspectionSubmissionOutcome> => {
    const submissionKey = data.submissionKey?.trim() || crypto.randomUUID();
    const existingRequestId = await findExistingRecordIdBySubmissionKey('SewerBaitingRequests', submissionKey);
    const existingRequest = existingRequestId ? await zite.sewerBaitingRequests.findOne({ id: existingRequestId }) : undefined;
    if (existingRequest) return existingInspectionOutcome(existingRequest);
    const { photosOrMaps, otherActivity, additionalInformation, noActivityObserved, ...fields } = data;
    const saved = await saveActivity({
      ...fields,
      submissionKey,
      noActivityObserved,
      details: [otherActivity, additionalInformation].filter(Boolean).join('\n\n'),
      photos: photosOrMaps,
    }, context.user);
    return { requestId: '', activityAreaId: saved.id, sent: false, deliveryReason: 'skipped', deduplicated: saved.deduplicated };
  });

export const sendInspectionToPestec = signedInFn({ method: 'POST', description: 'Emails a saved baiting request to the Pestec recipients (supervisors only)' })
  .validator(z.object({ requestId: z.string() }))
  .handler(async ({ data, context }) => {
    refuseRetiredPestecAction();
    await requireSupervisor(context.user, 'send baiting requests to Pestec');
    return sendRequestToPestec(data.requestId, context.user.id);
  });

export const openPestecReportForm = signedInFn({ method: 'POST', description: 'Gives the Pestec report form link for one baiting request while Pestec emails are tests (supervisors only)' })
  .validator(z.object({ requestId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    refuseRetiredPestecAction();
    await requireSupervisor(context.user, 'open the Pestec report form');
    return openTestReportForm(data.requestId);
  });

export const listPestecRecipients = signedInFn({ method: 'GET', description: 'Lists configured Pestec email recipients' })
  .handler(async () => {
    const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100, sort: [{ field: 'email', direction: 'asc' }] });
    return records.map(({ id, email, name }) => ({ id, email: email ?? '', name: name ?? '' }));
  });

export const addPestecRecipient = signedInFn({ method: 'POST', description: 'Adds a Pestec inspection-report recipient' })
  .validator(z.object({ email: z.string().email(), name: z.string().trim().max(120).optional() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change Pestec recipients');
    const email = data.email.trim().toLowerCase();
    if (!isAllowedPestecRecipient(email)) throw new ZiteError('BAD_REQUEST', RECIPIENT_RULE);
    // Match within Pestec recipients only: a staff address may also be saved for replies or mosquito alerts.
    const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100 });
    if (records.some(record => record.email?.trim().toLowerCase() === email)) return;
    await zite.emailRecipients.create({ record: { email, name: data.name?.trim() || null, recipientType: 'Pestec' } });
  });

export const removePestecRecipient = signedInFn({ method: 'POST', description: 'Removes a Pestec inspection-report recipient' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change Pestec recipients');
    const recipient = await zite.emailRecipients.findOne({ id: data.id });
    if (!recipient || recipient.recipientType !== 'Pestec') throw new ZiteError('NOT_FOUND', 'No such Pestec recipient');
    await zite.emailRecipients.delete({ id: data.id });
  });
