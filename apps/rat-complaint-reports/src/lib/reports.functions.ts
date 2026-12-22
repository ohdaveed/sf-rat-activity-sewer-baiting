import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite, type ComplaintsRecordType } from 'zitejs/db';
import { ensureRequestNumber, sendInspectionToPestecRecord, toActivityView, toComplaintSummary, toNoteView, toRequestView } from './reports.server';
import { loadPestecResponses } from './pestec-staff.server';
import { loadQueuePestecSummaries } from './queue-pestec.server';
import { isAllowedPestecRecipient, RECIPIENT_RULE } from './pestec-recipients';
import { complaintAccess, isSupervisor, loadVisibleComplaint, requireSupervisor, requireTeamMember } from './access.server';
import { findQueuePage, PAGE_SIZE, QUEUE_STATUS_OPTIONS } from './complaint-list.server';
import { sfToday, statusAfterInspection, statusChange } from './complaint-status.server';
import {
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

const complaintFields = ['complaintId', '_311CaseNumber', 'locationId', 'dateReceived', 'locationType', 'address', 'crossStreet', 'unitNumber', 'blockLot', 'zipCode', 'latitude', 'longitude', 'complaintType', 'methodReceived', 'facilityName', 'facilityWebsite', 'facilityOwnership', 'facilityContactName', 'facilityContactPhone', 'facilityContactEmail', 'assignedProgram', 'assignedInspector', 'dateAssigned', 'complaintDetails', 'status', 'dateClosed', 'geocodeStatus', 'sourceDocuments', 'archived', 'createdAt', 'censusTract'] as const;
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
    const { ids, total } = await findQueuePage({ ...data, userId: context.user.id });
    if (!ids.length) return { records: [], total, page: data.page, pageSize: PAGE_SIZE };
    const [found, pestec] = await Promise.all([
      zite.complaints.findAll({ filters: { id: { in: ids } }, fields: [...complaintFields], limit: PAGE_SIZE }),
      loadQueuePestecSummaries(ids),
    ]);
    const byId = new Map(found.records.map(record => [record.id, record]));
    const records = ids.flatMap(id => {
      const record = byId.get(id);
      return record ? [{ ...clientComplaint(record), pestec: pestec.get(id) ?? null }] : [];
    });
    return { records, total, page: data.page, pageSize: PAGE_SIZE };
  });

export const getComplaintDetails = signedInFn({ method: 'GET', description: 'Loads a complaint, its notes, and technician inspection activity' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const [found, notes, areas, requests] = await Promise.all([
      zite.complaints.findOne({ id: data.id, fields: [...complaintFields] }),
      zite.complaintNotes.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.activityAreas.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.sewerBaitingRequests.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
    ]);
    const complaint = await loadVisibleComplaint(context.user, found);
    const [pestecVisits, access] = await Promise.all([
      loadPestecResponses(requests.records.map(request => request.id)),
      complaintAccess(context.user, complaint),
    ]);
    return {
      access,
      complaint: clientComplaint(complaint),
      notes: notes.records.map(toNoteView),
      activityAreas: areas.records.map(toActivityView),
      requests: requests.records.map(request => ({ ...toRequestView(request), pestecVisits: pestecVisits.filter(visit => visit.requestId === request.id) })),
    };
  });

export const listTechnicians = signedInFn({ method: 'GET', description: 'Lists staff members who can be assigned to a complaint' })
  .handler(async () => {
    const { records } = await zite.auth.findAllUsers({ appIds: ['4zm1c9duzo'], limit: 200, sort: [{ field: 'name', direction: 'asc' }] });
    return records.map(user => ({ id: user.id, name: user.name, email: user.email }));
  });

const attachmentSchema = z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).optional();
const initialNoteSchema = z.object({
  noteDate: z.string().max(20),
  note: z.string().trim().min(1).max(20_000),
});
const complaintInput = z.object({
  complaintId: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/),
  caseNumber: z.string().optional(),
  dateReceived: z.string().optional(),
  dateClosed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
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

/** Links any unlinked Sewer Baiting Requests matching this Complaint ID (spec 4.2). */
async function linkOrphanedBaitingRequests(complaintIdNumber: string, complaintRecordId: string, currentStatus: string): Promise<boolean> {
  const trimmed = complaintIdNumber.trim();
  if (!trimmed) return false;
  try {
    const { rows } = await zite.sql({
      query: `SELECT r.id::text AS id
        FROM "SewerBaitingRequests" r
        LEFT JOIN "ComplaintsSewerBaitingRequests" l ON l."sewerBaitingRequestsId" = r.id
        WHERE l."complaintsId" IS NULL
          AND UPPER(TRIM(COALESCE(r."complaintIdEntered", ''))) = UPPER($1)
        LIMIT 100`,
      params: [trimmed],
    });
    if (!rows.length) return false;
    let linked = 0;
    for (const row of rows) {
      try {
        await zite.sewerBaitingRequests.update({ id: String(row.id), record: { complaint: [complaintRecordId] } });
        linked += 1;
      } catch (error) {
        console.warn('Could not link orphaned baiting request during complaint creation.', row.id, error);
      }
    }
    if (linked > 0 && currentStatus !== 'Closed' && currentStatus !== 'Request Sent') {
      await zite.complaints.update({ id: complaintRecordId, record: { status: 'Request Sent' } });
      return true;
    }
  } catch (error) {
    console.warn('Could not check orphaned baiting requests during complaint creation.', complaintRecordId, error);
  }
  return false;
}

export const createComplaint = signedInFn({ method: 'POST', description: 'Creates an HHP complaint report without complainant identity fields' })
  .validator(complaintInput)
  .handler(async ({ data, context }) => {
    // IDs are typed by staff, so check case-insensitively across every complaint, archived ones included.
    const holders = await complaintsWithId(data.complaintId);
    if (holders.length) throw new ZiteError('CONFLICT', duplicateIdMessage(data.complaintId));
    const inspectorId = data.assignedInspectorId ?? context.user.id;
    if (inspectorId !== context.user.id) await requireTeamMember(inspectorId);
    const dateClosed = data.dateClosed?.trim() || null;
    const initialStatus = dateClosed ? 'Closed' : 'Open';
    const dateReceived = data.dateReceived?.trim() || null;
    const created = await zite.complaints.create({
      record: {
        complaintId: data.complaintId,
        _311CaseNumber: data.caseNumber?.trim() || null,
        locationId: data.locationId?.trim() || null,
        dateReceived,
        dateClosed,
        locationType: data.locationType || null,
        address: data.address.trim(),
        crossStreet: data.crossStreet?.trim() || null,
        unitNumber: data.unitNumber?.trim() || null,
        blockLot: data.blockLot?.trim() || null,
        censusTract: data.censusTract?.trim() || null,
        zipCode: data.zipCode?.trim() || null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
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
        geocodeStatus: data.latitude !== undefined && data.longitude !== undefined ? 'Mapped' : 'Needs Pin',
        sourceDocuments: data.sourceDocuments ?? [],
        archived: false,
      },
    });
    // Zite fields can't be made unique, so two saves of the same new ID can both pass the check above.
    // The earliest complaint keeps the ID; a later one removes itself, so exactly one survives.
    const owners = await complaintsWithId(data.complaintId);
    if (owners.length > 1 && owners[0] !== created.id && owners.includes(created.id)) {
      await zite.complaints.delete({ id: created.id });
      throw new ZiteError('CONFLICT', duplicateIdMessage(data.complaintId));
    }
    if (data.initialNotes?.length) {
      for (const note of data.initialNotes) {
        const body = note.note.trim();
        if (!body) continue;
        try {
          await zite.complaintNotes.create({
            record: {
              complaint: [created.id],
              noteDate: note.noteDate?.trim() || dateReceived || sfToday(),
              note: body,
              author: [context.user.id],
              noteType: 'Field Note',
            },
          });
        } catch (error) {
          console.warn('Could not save initial complaint note.', created.id, error);
        }
      }
    }
    await linkOrphanedBaitingRequests(data.complaintId, created.id, created.status ?? 'Open').catch(err =>
      console.warn('Could not auto-link orphaned baiting requests.', err),
    );
    return clientComplaint(created);
  });

const statusSchema = z.enum(['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed']);
const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const updateComplaint = signedInFn({ method: 'POST', description: 'Updates complaint assignment and review status' })
  .validator(z.object({ id: z.string(), status: statusSchema.optional(), assignedInspectorId: z.string().min(1).optional(), dateAssigned: dayString.nullable().optional(), dateClosed: dayString.nullable().optional() }))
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
    note: z.string().trim().min(1).max(5000),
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
        const created = await zite.complaintNotes.create({
          record: {
            noteDate: data.noteDate ?? sfToday(),
            note: data.note,
            complaint: [complaint.id],
            author: [context.user.id],
            noteType: 'Field Note',
            ...(submissionKey ? { submissionKey } : {}),
          },
        });
        return toNoteView(created);
      },
    });
    return { note: result, deduplicated };
  });

const areaSignsEnum = z.enum(['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other']);
const activityAreaLocationTypeEnum = z.enum(['Residential', 'Business', 'Park', 'Street / Sidewalk', 'Other']);
const activityAreaInput = z.object({
  complaintId: z.string(),
  submissionKey: submissionKeySchema.optional(),
  location: z.string().trim().min(1).max(500),
  crossStreet: z.string().trim().max(500).optional(),
  zipCode: z.string().trim().max(20).optional(),
  locationType: activityAreaLocationTypeEnum.nullable().optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  dateObserved: dayString.optional(),
  signsObserved: z.array(areaSignsEnum),
  activityLevel: z.enum(['Low', 'Moderate', 'High']).nullable().optional(),
  details: z.string().trim().max(5000).optional(),
  photos: attachmentSchema,
});

export const addActivityArea = signedInFn({ method: 'POST', description: 'Records a rodent activity area linked to a complaint with offline retry idempotency' })
  .validator(activityAreaInput)
  .handler(async ({ data, context }) => {
    const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.complaintId }));
    if (complaint.archived) throw new ZiteError('BAD_REQUEST', 'Restore this complaint before adding an activity area.');
    const submissionKey = data.submissionKey?.trim() || undefined;
    const complaintLocationType = complaint.locationType && activityAreaLocationTypeEnum.safeParse(complaint.locationType).success
      ? (complaint.locationType as z.infer<typeof activityAreaLocationTypeEnum>)
      : null;

    const { result, deduplicated } = await runIdempotentSubmission({
      submissionKey,
      findExisting: async key => {
        const existingId = await findExistingRecordIdBySubmissionKey('ActivityAreas', key);
        if (!existingId) return null;
        const existing = await zite.activityAreas.findOne({ id: existingId });
        return existing ? toActivityView(existing) : null;
      },
      createNew: async () => {
        const record = {
          location: data.location.trim(),
          crossStreet: data.crossStreet?.trim() || null,
          complaint: [complaint.id],
          locationType: data.locationType ?? complaintLocationType,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          zipCode: data.zipCode?.trim() || complaint.zipCode || null,
          dateObserved: data.dateObserved ?? sfToday(),
          details: data.details?.trim() || null,
          signsObserved: data.signsObserved,
          activityLevel: data.activityLevel ?? null,
          photos: data.photos ?? [],
          addedBy: [context.user.id],
          ...(submissionKey ? { submissionKey } : {}),
        };
        if (submissionKey) {
          const areaResult = await zite.activityAreas.bulkCreate({ records: [record], matchOn: ['submissionKey'] });
          const created = areaResult.records[0];
          if (!created) throw new ZiteError('CONFLICT', 'The activity area could not be saved');
          return toActivityView(created);
        }
        const created = await zite.activityAreas.create({ record });
        return toActivityView(created);
      },
    });
    return { activityArea: result, deduplicated };
  });

const inspectionInput = z.object({
  complaintId: z.string(), submissionKey: submissionKeySchema.optional(), existingActivityAreaId: z.string().min(1).optional(), dateObserved: z.string().min(1), location: z.string().min(1),
  crossStreet: z.string().optional(), zipCode: z.string().optional(), latitude: z.number().finite().optional(), longitude: z.number().finite().optional(),
  noActivityObserved: z.boolean(), pestsObserved: z.array(z.enum(['Rats', 'Mice', 'Cockroaches', 'Other pest'])),
  signsObserved: z.array(areaSignsEnum),
  otherActivity: z.string().optional(), activityLevel: z.enum(['Low', 'Moderate', 'High']).nullable().optional(),
  treeWellsWithActivity: z.number().int().min(0).nullable().optional(), catchBasinsWithActivity: z.number().int().min(0).nullable().optional(),
  foodAndGarbageSources: z.string().optional(), harborageSitesObserved: z.string().optional(), additionalInformation: z.string().optional(),
  photosOrMaps: attachmentSchema,
  sendToPestec: z.boolean().default(true),
});

export const createInspectionReport = signedInFn({ method: 'POST', description: 'Records field activity and sends the technician report to Pestec when a recipient is configured' })
  .validator(inspectionInput)
  .handler(async ({ data, context }): Promise<InspectionSubmissionOutcome> => {
    const complaint = await loadVisibleComplaint(context.user, await zite.complaints.findOne({ id: data.complaintId }));
    if (complaint.archived) throw new ZiteError('BAD_REQUEST', 'Restore this complaint before recording an inspection.');
    const submissionKey = data.submissionKey?.trim() || crypto.randomUUID();

    // Check for an already-synced request first so offline retries never create duplicates or re-email Pestec.
    const existingRequestId = await findExistingRecordIdBySubmissionKey('SewerBaitingRequests', submissionKey);
    if (existingRequestId) {
      const existingRequest = await zite.sewerBaitingRequests.findOne({ id: existingRequestId });
      if (existingRequest) {
        const existingAreaId = await findExistingRecordIdBySubmissionKey('ActivityAreas', submissionKey);
        return existingInspectionOutcome(existingRequest, existingAreaId ?? '');
      }
    }

    const photos = data.photosOrMaps ?? [];
    let areaId = '';
    if (data.existingActivityAreaId) {
      const existingArea = await zite.activityAreas.findOne({ id: data.existingActivityAreaId });
      const linked = [existingArea?.complaint ?? []].flat();
      if (existingArea && linked.includes(complaint.id)) {
        areaId = existingArea.id;
      }
    }
    if (!areaId) {
      const existingAreaId = await findExistingRecordIdBySubmissionKey('ActivityAreas', submissionKey);
      areaId = existingAreaId ?? '';
    }
    if (!areaId) {
      const areaResult = await zite.activityAreas.bulkCreate({
        records: [{
          location: data.location.trim(), crossStreet: data.crossStreet?.trim() || null, complaint: [complaint.id],
          locationType: complaint.locationType ?? null, latitude: data.latitude ?? null, longitude: data.longitude ?? null,
          zipCode: data.zipCode?.trim() || complaint.zipCode || null,
          details: [data.otherActivity, data.additionalInformation].filter(Boolean).join('\n\n') || null,
          signsObserved: data.signsObserved, activityLevel: data.noActivityObserved ? null : data.activityLevel ?? null,
          photos, addedBy: [context.user.id], submissionKey,
        }],
        matchOn: ['submissionKey'],
      });
      const area = areaResult.records[0];
      if (!area) throw new ZiteError('CONFLICT', 'The inspection location could not be saved');
      areaId = area.id;
    }

    try {
      const requestResult = await zite.sewerBaitingRequests.bulkCreate({
        records: [{
          locationOfSewer: data.location.trim(), dateActivityObserved: data.dateObserved, complaint: [complaint.id],
          complaintIdEntered: complaint.complaintId ?? '', activityArea: [areaId], observedRodentActivity: data.signsObserved,
          pestsObserved: data.pestsObserved, otherActivity: data.otherActivity?.trim() || null,
          treeWellsWithActivity: data.treeWellsWithActivity ?? null, catchBasinsWithActivity: data.catchBasinsWithActivity ?? null,
          activityLevel: data.noActivityObserved ? null : data.activityLevel ?? null,
          foodAndGarbageSources: data.foodAndGarbageSources?.trim() || null,
          harborageSitesObserved: data.harborageSitesObserved?.trim() || null,
          additionalInformation: data.additionalInformation?.trim() || null, photosOrMaps: photos,
          zipCode: data.zipCode?.trim() || complaint.zipCode || null, latitude: data.latitude ?? null, longitude: data.longitude ?? null,
          requestedBy: [context.user.id], status: 'Not sent', needsResend: false, resendCount: 0,
          lastEditedAt: new Date().toISOString(), submissionKey,
        }],
        matchOn: ['submissionKey'],
      });
      const request = requestResult.records[0];
      if (!request) throw new ZiteError('CONFLICT', 'The inspection report could not be saved');
      await ensureRequestNumber(request);
      // A Closed complaint stays Closed; anything else moves to Inspected or No Activity.
      const nextStatus = statusAfterInspection(complaint.status, data.noActivityObserved);
      if (nextStatus !== complaint.status) await zite.complaints.update({ id: complaint.id, record: { status: nextStatus } });
      if (!data.sendToPestec) {
        return { requestId: request.id, activityAreaId: areaId, sent: false, deliveryReason: 'skipped', deduplicated: false };
      }
      const delivery = await sendInspectionToPestecRecord(request.id);
      return { requestId: request.id, activityAreaId: areaId, sent: delivery.sent, deliveryReason: delivery.reason, deduplicated: false };
    } catch (error) {
      console.error('The technician activity was saved, but completing the Pestec handoff failed.', error);
      if (error instanceof ZiteError) throw error;
      return { requestId: '', activityAreaId: areaId, sent: false, deliveryReason: 'send_failed', deduplicated: false };
    }
  });

export const sendInspectionToPestec = signedInFn({ method: 'POST', description: 'Sends a saved technician activity report to the configured Pestec recipients' })
  .validator(z.object({ requestId: z.string() }))
  .handler(async ({ data }) => sendInspectionToPestecRecord(data.requestId));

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
    await zite.emailRecipients.bulkCreate({ records: [{ email, name: data.name?.trim() || null, recipientType: 'Pestec' }], matchOn: ['email'] });
  });

export const removePestecRecipient = signedInFn({ method: 'POST', description: 'Removes a Pestec inspection-report recipient' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change Pestec recipients');
    const recipient = await zite.emailRecipients.findOne({ id: data.id });
    if (!recipient || recipient.recipientType !== 'Pestec') throw new ZiteError('NOT_FOUND', 'No such Pestec recipient');
    await zite.emailRecipients.delete({ id: data.id });
  });
