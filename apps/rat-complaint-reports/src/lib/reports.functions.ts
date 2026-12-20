import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite, type ComplaintsRecordType } from 'zitejs/db';
import { ensureRequestNumber, sendInspectionToPestecRecord, toActivityView, toComplaintSummary, toNoteView, toRequestView } from './reports.server';
import { loadPestecResponses } from './pestec-staff.server';
import { loadQueuePestecSummaries } from './queue-pestec.server';
import { isAllowedPestecRecipient, RECIPIENT_RULE } from './pestec-recipients';
import { healthCodeFindings } from './health-code';

const complaintFields = ['complaintId', '_311CaseNumber', 'locationId', 'dateReceived', 'locationType', 'address', 'crossStreet', 'unitNumber', 'blockLot', 'zipCode', 'latitude', 'longitude', 'complaintType', 'methodReceived', 'facilityName', 'facilityWebsite', 'facilityOwnership', 'facilityContactName', 'facilityContactPhone', 'facilityContactEmail', 'assignedProgram', 'assignedInspector', 'dateAssigned', 'complaintDetails', 'status', 'dateClosed', 'geocodeStatus', 'sourceDocuments', 'archived', 'createdAt', 'censusTract'] as const;
const clientComplaint = (record: ComplaintsRecordType) => {
  const summary = toComplaintSummary(record);
  return { ...summary, sourceDocuments: (record.sourceDocuments ?? []).map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment' })) };
};

export const listComplaints = signedInFn({ method: 'GET', description: 'Lists complaint reports for the staff dashboard' })
  .validator(z.object({ offset: z.number().int().min(0).default(0), who: z.enum(['mine', 'all']).default('all') }))
  .handler(async ({ data, context }) => {
    // "Mine" is the complaints assigned to the signed-in staff member; assignedInspector holds user ids.
    const { records, hasMore } = await zite.complaints.findAll({
      fields: [...complaintFields], offset: data.offset, limit: 50,
      ...(data.who === 'mine' ? { filters: { assignedInspector: context.user.id } } : {}),
      sort: [{ field: 'createdAt', direction: 'desc' }],
    });
    const pestec = await loadQueuePestecSummaries(records.map(record => record.id));
    return { records: records.map(record => ({ ...clientComplaint(record), pestec: pestec.get(record.id) ?? null })), hasMore };
  });

export const getComplaintDetails = signedInFn({ method: 'GET', description: 'Loads a complaint, its notes, and technician inspection activity' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const [complaint, notes, areas, requests] = await Promise.all([
      zite.complaints.findOne({ id: data.id, fields: [...complaintFields] }),
      zite.complaintNotes.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.activityAreas.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.sewerBaitingRequests.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
    ]);
    if (!complaint) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    const pestecVisits = await loadPestecResponses(requests.records.map(request => request.id));
    return {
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
const complaintInput = z.object({
  complaintId: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/), caseNumber: z.string().optional(), dateReceived: z.string().min(1),
  locationType: z.enum(['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other']),
  complaintType: z.enum(['', 'Rats', 'Mice', 'Other pest']),
  methodReceived: z.enum(['311', 'Phone', 'Email', 'Walk-in', 'Referral']).optional(),
  address: z.string().min(1), locationId: z.string().optional(), crossStreet: z.string().optional(),
  unitNumber: z.string().optional(), blockLot: z.string().optional(), zipCode: z.string().optional(), censusTract: z.string().optional(),
  latitude: z.number().finite().optional(), longitude: z.number().finite().optional(),
  facilityName: z.string().optional(), facilityWebsite: z.string().url().or(z.literal('')).optional(), facilityOwnership: z.string().optional(), facilityContactName: z.string().optional(),
  facilityContactPhone: z.string().optional(), facilityContactEmail: z.string().email().or(z.literal('')).optional(),
  complaintDetails: z.string().min(1), sourceDocuments: attachmentSchema,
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
  .handler(async ({ data }) => {
    // IDs are typed by staff, so check case-insensitively across every complaint, archived ones included.
    const holders = await complaintsWithId(data.complaintId);
    if (holders.length) throw new ZiteError('CONFLICT', duplicateIdMessage(data.complaintId));
    const created = await zite.complaints.create({
      record: {
        complaintId: data.complaintId,
        _311CaseNumber: data.caseNumber?.trim() || null,
        locationId: data.locationId?.trim() || null,
        dateReceived: data.dateReceived,
        locationType: data.locationType,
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
        complaintDetails: data.complaintDetails.trim(),
        status: 'Open',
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
    return clientComplaint(created);
  });

const statusSchema = z.enum(['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed']);
export const updateComplaint = signedInFn({ method: 'POST', description: 'Updates complaint assignment and review status' })
  .validator(z.object({ id: z.string(), status: statusSchema.optional(), assignedInspectorId: z.string().nullable().optional(), dateAssigned: z.string().nullable().optional(), dateClosed: z.string().nullable().optional() }))
  .handler(async ({ data }) => {
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    const record: Record<string, unknown> = {};
    if (data.status !== undefined) record.status = data.status;
    if (data.assignedInspectorId !== undefined) record.assignedInspector = data.assignedInspectorId ? [data.assignedInspectorId] : null;
    if (data.dateAssigned !== undefined) record.dateAssigned = data.dateAssigned || null;
    if (data.dateClosed !== undefined) record.dateClosed = data.dateClosed || null;
    await zite.complaints.update({ id: data.id, record });
    const updated = await zite.complaints.findOne({ id: data.id, fields: [...complaintFields] });
    if (!updated) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    return clientComplaint(updated);
  });

export const archiveComplaint = signedInFn({ method: 'POST', description: 'Archives a complaint while preserving its inspection history' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    await zite.complaints.update({ id: data.id, record: { archived: true, archivedAt: new Date().toISOString(), archivedBy: [context.user.id] } });
  });

export const addComplaintNote = signedInFn({ method: 'POST', description: 'Adds an internal field note to a complaint report' })
  .validator(z.object({ complaintId: z.string(), note: z.string().trim().min(1).max(5000) }))
  .handler(async ({ data, context }) => {
    const complaint = await zite.complaints.findOne({ id: data.complaintId });
    if (!complaint) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    await zite.complaintNotes.create({ record: { noteDate: new Date().toISOString().slice(0, 10), note: data.note, complaint: [complaint.id], author: [context.user.id], noteType: 'Field Note' } });
  });

const inspectionInput = z.object({
  complaintId: z.string(), submissionKey: z.string().uuid(), dateObserved: z.string().min(1), location: z.string().min(1),
  crossStreet: z.string().optional(), zipCode: z.string().optional(), latitude: z.number().finite().optional(), longitude: z.number().finite().optional(),
  noActivityObserved: z.boolean(), pestsObserved: z.array(z.enum(['Rats', 'Mice', 'Cockroaches', 'Other pest'])),
  signsObserved: z.array(z.enum(['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'])),
  otherActivity: z.string().optional(), activityLevel: z.enum(['Low', 'Moderate', 'High']).nullable().optional(),
  treeWellsWithActivity: z.number().int().min(0).nullable().optional(), catchBasinsWithActivity: z.number().int().min(0).nullable().optional(),
  foodAndGarbageSources: z.string().optional(), harborageSitesObserved: z.string().optional(), additionalInformation: z.string().optional(),
  photosOrMaps: attachmentSchema,
  healthCodeFindings: z.array(z.enum(healthCodeFindings)).optional(),
});

export const createInspectionReport = signedInFn({ method: 'POST', description: 'Records field activity and sends the technician report to Pestec when a recipient is configured' })
  .validator(inspectionInput)
  .handler(async ({ data, context }) => {
    const complaint = await zite.complaints.findOne({ id: data.complaintId });
    if (!complaint) throw new ZiteError('NOT_FOUND', 'No such complaint report');
    const photos = data.photosOrMaps ?? [];
    const areaResult = await zite.activityAreas.bulkCreate({
      records: [{
        location: data.location.trim(), crossStreet: data.crossStreet?.trim() || null, complaint: [complaint.id],
        locationType: complaint.locationType ?? null, latitude: data.latitude ?? null, longitude: data.longitude ?? null,
        zipCode: data.zipCode?.trim() || complaint.zipCode || null,
        details: [data.otherActivity, data.additionalInformation].filter(Boolean).join('\n\n') || null,
        signsObserved: data.signsObserved, activityLevel: data.noActivityObserved ? null : data.activityLevel ?? null,
        photos, addedBy: [context.user.id], submissionKey: data.submissionKey,
      }],
      matchOn: ['submissionKey'],
    });
    const area = areaResult.records[0];
    if (!area) throw new ZiteError('CONFLICT', 'The inspection location could not be saved');

    try {
      const requestResult = await zite.sewerBaitingRequests.bulkCreate({
        records: [{
          locationOfSewer: data.location.trim(), dateActivityObserved: data.dateObserved, complaint: [complaint.id],
          complaintIdEntered: complaint.complaintId ?? '', activityArea: [area.id], observedRodentActivity: data.signsObserved,
          pestsObserved: data.pestsObserved, otherActivity: data.otherActivity?.trim() || null,
          treeWellsWithActivity: data.treeWellsWithActivity ?? null, catchBasinsWithActivity: data.catchBasinsWithActivity ?? null,
          activityLevel: data.noActivityObserved ? null : data.activityLevel ?? null,
          foodAndGarbageSources: data.foodAndGarbageSources?.trim() || null,
          harborageSitesObserved: data.harborageSitesObserved?.trim() || null,
          additionalInformation: data.additionalInformation?.trim() || null, photosOrMaps: photos,
          healthCodeFindings: data.healthCodeFindings ?? [],
          zipCode: data.zipCode?.trim() || complaint.zipCode || null, latitude: data.latitude ?? null, longitude: data.longitude ?? null,
          requestedBy: [context.user.id], status: 'Not sent', needsResend: false, resendCount: 0,
          lastEditedAt: new Date().toISOString(), submissionKey: data.submissionKey,
        }],
        matchOn: ['submissionKey'],
      });
      const request = requestResult.records[0];
      if (!request) throw new ZiteError('CONFLICT', 'The inspection report could not be saved');
      await ensureRequestNumber(request);
      await zite.complaints.update({ id: complaint.id, record: { status: data.noActivityObserved ? 'No Activity' : 'Inspected' } });
      const delivery = await sendInspectionToPestecRecord(request.id);
      return { requestId: request.id, activityAreaId: area.id, sent: delivery.sent, deliveryReason: delivery.reason };
    } catch (error) {
      console.error('The technician activity was saved, but completing the Pestec handoff failed.', error);
      if (error instanceof ZiteError) throw error;
      return { requestId: '', activityAreaId: area.id, sent: false, deliveryReason: 'send_failed' as const };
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
  .handler(async ({ data }) => {
    const email = data.email.trim().toLowerCase();
    if (!isAllowedPestecRecipient(email)) throw new ZiteError('BAD_REQUEST', RECIPIENT_RULE);
    await zite.emailRecipients.bulkCreate({ records: [{ email, name: data.name?.trim() || null, recipientType: 'Pestec' }], matchOn: ['email'] });
  });

export const removePestecRecipient = signedInFn({ method: 'POST', description: 'Removes a Pestec inspection-report recipient' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const recipient = await zite.emailRecipients.findOne({ id: data.id });
    if (!recipient || recipient.recipientType !== 'Pestec') throw new ZiteError('NOT_FOUND', 'No such Pestec recipient');
    await zite.emailRecipients.delete({ id: data.id });
  });
