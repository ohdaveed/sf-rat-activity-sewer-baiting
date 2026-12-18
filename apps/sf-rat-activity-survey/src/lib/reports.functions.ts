import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite, type ComplaintsRecordType } from 'zitejs/db';
import { sendInspectionToPestecRecord, toActivityView, toComplaintSummary, toNoteView, toRequestView } from './reports.server';

const APP_ID = 'eal1nx2pdc';
const complaintFields = ['complaintId', '_311CaseNumber', 'locationId', 'dateReceived', 'locationType', 'address', 'crossStreet', 'unitNumber', 'blockLot', 'zipCode', 'latitude', 'longitude', 'complaintType', 'methodReceived', 'facilityName', 'facilityOwnership', 'facilityContactName', 'facilityContactPhone', 'facilityContactEmail', 'assignedProgram', 'assignedInspector', 'dateAssigned', 'complaintDetails', 'status', 'dateClosed', 'geocodeStatus', 'sourceDocuments', 'archived', 'createdAt'] as const;
const clientComplaint = (record: ComplaintsRecordType) => {
  const summary = toComplaintSummary(record);
  return { ...summary, sourceDocuments: (record.sourceDocuments ?? []).map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment' })) };
};
const requireStaff = (email: string) => {
  if (!email.trim().toLowerCase().endsWith('@sfdph.org')) throw new ZiteError('FORBIDDEN', 'Only SF Environmental Health staff can use this app');
};
const isSupervisor = async (email: string) => {
  const { records } = await zite.supervisors.findAll({ limit: 100 });
  return records.some(record => (record.email ?? '').trim().toLowerCase() === email.toLowerCase());
};
const requireSupervisor = async (email: string) => {
  requireStaff(email);
  if (!await isSupervisor(email)) throw new ZiteError('FORBIDDEN', 'Supervisor access is required');
};
const assignedTo = (record: { assignedInspector?: string | string[] }, userId: string) => [record.assignedInspector ?? []].flat().includes(userId);
const requestOwner = (record: { requestedBy?: string | string[] }, userId: string) => [record.requestedBy ?? []].flat().includes(userId);
const canManageComplaint = async (record: ComplaintsRecordType, user: { id: string; email: string }) => { requireStaff(user.email); return await isSupervisor(user.email) || assignedTo(record, user.id); };

export const getAppBootstrap = signedInFn({ method: 'GET', description: 'Loads the signed-in technician profile and supervisor access' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    const [supervisor, profile] = await Promise.all([
      isSupervisor(context.user.email),
      zite.technicianProfiles.findOne({ filters: { technician: context.user.id } }),
    ]);
    return { user: { id: context.user.id, name: context.user.name, email: context.user.email }, isSupervisor: supervisor, workPhone: profile?.workPhone ?? '' };
  });

export const listComplaints = signedInFn({ method: 'GET', description: 'Lists active and archived complaints for the internal queue' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    const supervisor = await isSupervisor(context.user.email);
    const { records, hasMore } = await zite.complaints.findAll({
      fields: [...complaintFields], limit: 2000, sort: [{ field: 'dateReceived', direction: 'desc' }],
    });
    return { records: records.filter(record => supervisor || !record.archived).map(clientComplaint), hasMore };
  });

export const getComplaintDetails = signedInFn({ method: 'GET', description: 'Loads a complaint, its notes, activity areas, and linked baiting requests' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const [complaint, notes, areas, requests, users] = await Promise.all([
      zite.complaints.findOne({ id: data.id, fields: [...complaintFields] }),
      zite.complaintNotes.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'noteDate', direction: 'desc' }] }),
      zite.activityAreas.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'dateObserved', direction: 'desc' }] }),
      zite.sewerBaitingRequests.findAll({ filters: { complaint: data.id }, limit: 100, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.auth.findAllUsers({ appIds: [APP_ID], limit: 2000 }),
    ]);
    if (!complaint || (complaint.archived && !await isSupervisor(context.user.email))) throw new ZiteError('NOT_FOUND', 'No such complaint');
    const names = new Map(users.records.map(user => [user.id, user.name || user.email]));
    return {
      complaint: clientComplaint(complaint),
      notes: complaint.archived ? [] : notes.records.map(note => ({ ...toNoteView(note), authorId: [note.author ?? []].flat()[0] ?? '', authorName: names.get([note.author ?? []].flat()[0] ?? '') ?? 'Staff member' })),
      activityAreas: complaint.archived ? [] : areas.records.map(toActivityView),
      requests: requests.records.map(request => ({ ...toRequestView(request), requestedBy: [request.requestedBy ?? []].flat()[0] ?? '' })),
      canManage: await canManageComplaint(complaint, context.user),
      isSupervisor: await isSupervisor(context.user.email),
    };
  });

export const listTechnicians = signedInFn({ method: 'GET', description: 'Lists staff who can be assigned to complaints' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    const { records } = await zite.auth.findAllUsers({ appIds: [APP_ID], limit: 2000, sort: [{ field: 'name', direction: 'asc' }] });
    return records.filter(user => user.email.toLowerCase().endsWith('@sfdph.org')).map(user => ({ id: user.id, name: user.name, email: user.email }));
  });

export const getMapData = signedInFn({ method: 'GET', description: 'Loads complaint, activity-area, and baiting-request locations for the team map' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    const [complaints, areas, requests] = await Promise.all([
      zite.complaints.findAll({ fields: ['complaintId', 'address', 'latitude', 'longitude', 'status', 'archived', 'locationType'], limit: 2000, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.activityAreas.findAll({ fields: ['location', 'latitude', 'longitude', 'activityLevel', 'complaint', 'createdAt'], limit: 2000, sort: [{ field: 'createdAt', direction: 'desc' }] }),
      zite.sewerBaitingRequests.findAll({ fields: ['locationOfSewer', 'crossStreet', 'latitude', 'longitude', 'status', 'complaint', 'createdAt'], limit: 2000, sort: [{ field: 'createdAt', direction: 'desc' }] }),
    ]);
    const activeIds = new Set(complaints.records.filter(record => !record.archived).map(record => record.id));
    const points = [
      ...complaints.records.filter(record => !record.archived && record.latitude != null && record.longitude != null).map(record => ({ id: record.id, kind: 'Complaint' as const, label: record.address || record.complaintId || 'Complaint', detail: `${record.complaintId ?? ''} · ${record.status ?? 'Open'}`, latitude: Number(record.latitude), longitude: Number(record.longitude) })),
      ...areas.records.filter(record => [record.complaint ?? []].flat().some(id => activeIds.has(id)) && record.latitude != null && record.longitude != null).map(record => ({ id: record.id, kind: 'Activity area' as const, label: record.location || 'Activity area', detail: record.activityLevel || 'Field activity', latitude: Number(record.latitude), longitude: Number(record.longitude) })),
      ...requests.records.filter(record => record.latitude != null && record.longitude != null).map(record => ({ id: record.id, kind: 'Baiting request' as const, label: [record.locationOfSewer, record.crossStreet].filter(Boolean).join(' & ') || 'Sewer request', detail: record.status || 'Not sent', latitude: Number(record.latitude), longitude: Number(record.longitude) })),
    ];
    return { points, limited: complaints.hasMore || areas.hasMore || requests.hasMore };
  });

const attachmentSchema = z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).optional();
const newComplaintId = () => `HHVC-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${crypto.randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`;
const complaintInput = z.object({
  complaintId: z.string().trim().max(100).optional(), caseNumber: z.string().optional(), dateReceived: z.string().optional(),
  locationType: z.string().trim().min(1), complaintType: z.string().trim().min(1), methodReceived: z.string().optional(),
  address: z.string().trim().min(1), locationId: z.string().optional(), crossStreet: z.string().optional(),
  unitNumber: z.string().optional(), blockLot: z.string().optional(), zipCode: z.string().optional(),
  latitude: z.number().finite().optional(), longitude: z.number().finite().optional(),
  facilityName: z.string().optional(), facilityOwnership: z.string().optional(), facilityContactName: z.string().optional(),
  facilityContactPhone: z.string().optional(), facilityContactEmail: z.string().email().or(z.literal('')).optional(),
  complaintDetails: z.string().optional(), sourceDocuments: attachmentSchema,
});

export const createComplaint = signedInFn({ method: 'POST', description: 'Creates a complaint report without collecting complainant identity' })
  .validator(complaintInput)
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const complaintId = data.complaintId?.trim() || newComplaintId();
    if (await zite.complaints.findOne({ filters: { complaintId } })) throw new ZiteError('CONFLICT', 'That Complaint ID already exists. Open the existing complaint instead.');
    const caseNumber = data.caseNumber?.trim();
    if (caseNumber && await zite.complaints.findOne({ filters: { _311CaseNumber: caseNumber } })) throw new ZiteError('CONFLICT', 'That 311 Case Number is already in use.');
    const record = await zite.complaints.create({ record: {
      complaintId, _311CaseNumber: caseNumber || null, locationId: data.locationId?.trim() || null, dateReceived: data.dateReceived || null,
      locationType: data.locationType.trim(), address: data.address.trim(), crossStreet: data.crossStreet?.trim() || null,
      unitNumber: data.unitNumber?.trim() || null, blockLot: data.blockLot?.trim() || null, zipCode: data.zipCode?.trim() || null,
      latitude: data.latitude ?? null, longitude: data.longitude ?? null, complaintType: data.complaintType.trim(),
      methodReceived: data.methodReceived?.trim() || null, facilityName: data.facilityName?.trim() || null,
      facilityOwnership: data.facilityOwnership?.trim() || null, facilityContactName: data.facilityContactName?.trim() || null,
      facilityContactPhone: data.facilityContactPhone?.trim() || null, facilityContactEmail: data.facilityContactEmail?.trim() || null,
      assignedProgram: 'Healthy Housing and Vector Control', complaintDetails: data.complaintDetails?.trim() || null,
      status: 'Open', geocodeStatus: data.latitude !== undefined && data.longitude !== undefined ? 'Mapped' : 'Needs Pin',
      sourceDocuments: data.sourceDocuments ?? [], archived: false,
    } });
    return clientComplaint(record);
  });

export const importComplaints = signedInFn({ method: 'POST', description: 'Imports up to 100 complaint rows from a CSV file' })
  .validator(z.object({ records: z.array(complaintInput).min(1).max(100) }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const imported = data.records.map(item => ({ ...item, complaintId: item.complaintId?.trim() || newComplaintId() }));
    const ids = imported.map(item => item.complaintId);
    const cases = imported.map(item => item.caseNumber?.trim()).filter((value): value is string => Boolean(value));
    const [existingIds, existingCases] = await Promise.all([
      zite.complaints.findAll({ filters: { complaintId: { in: ids } }, fields: ['complaintId'], limit: 100 }),
      cases.length ? zite.complaints.findAll({ filters: { _311CaseNumber: { in: cases } }, fields: ['_311CaseNumber'], limit: 100 }) : Promise.resolve({ records: [], hasMore: false }),
    ]);
    const seenIds = new Set(existingIds.records.map(record => (record.complaintId ?? '').toLowerCase()));
    const seenCases = new Set(existingCases.records.map(record => (record._311CaseNumber ?? '').toLowerCase()));
    const accepted = imported.filter(item => {
      const id = item.complaintId.trim().toLowerCase();
      const caseNumber = item.caseNumber?.trim().toLowerCase() ?? '';
      if (!id || !item.address.trim() || seenIds.has(id) || (caseNumber && seenCases.has(caseNumber))) return false;
      seenIds.add(id);
      if (caseNumber) seenCases.add(caseNumber);
      return true;
    });
    if (accepted.length) await zite.complaints.bulkCreate({ records: accepted.map(item => ({
      complaintId: item.complaintId.trim(), _311CaseNumber: item.caseNumber?.trim() || null, locationId: item.locationId?.trim() || null,
      dateReceived: item.dateReceived || null, locationType: item.locationType.trim(), address: item.address.trim(),
      crossStreet: item.crossStreet?.trim() || null, unitNumber: item.unitNumber?.trim() || null, blockLot: item.blockLot?.trim() || null,
      zipCode: item.zipCode?.trim() || null, latitude: item.latitude ?? null, longitude: item.longitude ?? null,
      complaintType: item.complaintType.trim(), methodReceived: item.methodReceived?.trim() || null,
      facilityName: item.facilityName?.trim() || null, facilityOwnership: item.facilityOwnership?.trim() || null,
      facilityContactName: item.facilityContactName?.trim() || null, facilityContactPhone: item.facilityContactPhone?.trim() || null,
      facilityContactEmail: item.facilityContactEmail?.trim() || null, assignedProgram: 'Healthy Housing and Vector Control',
      complaintDetails: item.complaintDetails?.trim() || null, status: 'Open', archived: false,
      geocodeStatus: item.latitude !== undefined && item.longitude !== undefined ? 'Mapped' : 'Needs Pin', sourceDocuments: item.sourceDocuments ?? [],
    })) });
    return { created: accepted.length, skipped: imported.length - accepted.length };
  });

const statusSchema = z.enum(['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed']);
export const updateComplaint = signedInFn({ method: 'POST', description: 'Updates a complaint assigned to the technician or managed by a supervisor' })
  .validator(z.object({
    id: z.string(), status: statusSchema.optional(), assignedInspectorId: z.string().nullable().optional(), dateAssigned: z.string().nullable().optional(), dateClosed: z.string().nullable().optional(),
    complaintId: z.string().trim().min(1).max(100).optional(), caseNumber: z.string().nullable().optional(), dateReceived: z.string().nullable().optional(),
    locationType: z.string().trim().min(1).optional(), address: z.string().trim().min(1).optional(), crossStreet: z.string().nullable().optional(),
    unitNumber: z.string().nullable().optional(), blockLot: z.string().nullable().optional(), zipCode: z.string().nullable().optional(),
    latitude: z.number().finite().nullable().optional(), longitude: z.number().finite().nullable().optional(), complaintType: z.string().trim().min(1).optional(),
    methodReceived: z.string().nullable().optional(), locationId: z.string().nullable().optional(), facilityName: z.string().nullable().optional(),
    facilityOwnership: z.string().nullable().optional(), facilityContactName: z.string().nullable().optional(), facilityContactPhone: z.string().nullable().optional(),
    facilityContactEmail: z.string().email().or(z.literal('')).nullable().optional(), complaintDetails: z.string().nullable().optional(),
  }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint');
    if (!await canManageComplaint(existing, context.user)) throw new ZiteError('FORBIDDEN', 'Only the assigned technician or a supervisor can edit this complaint');
    const complaintId = data.complaintId?.trim();
    if (complaintId && complaintId !== existing.complaintId) {
      const duplicate = await zite.complaints.findOne({ filters: { complaintId } });
      if (duplicate) throw new ZiteError('CONFLICT', 'That Complaint ID already exists.');
    }
    const caseNumber = data.caseNumber?.trim() ?? '';
    if (caseNumber && caseNumber !== existing._311CaseNumber) {
      const duplicate = await zite.complaints.findOne({ filters: { _311CaseNumber: caseNumber } });
      if (duplicate) throw new ZiteError('CONFLICT', 'That 311 Case Number is already in use.');
    }
    const record: Record<string, unknown> = {};
    if (data.status !== undefined) record.status = data.status;
    if (data.assignedInspectorId !== undefined) record.assignedInspector = data.assignedInspectorId ? [data.assignedInspectorId] : null;
    if (data.dateAssigned !== undefined) record.dateAssigned = data.dateAssigned || null;
    if (data.dateClosed !== undefined) record.dateClosed = data.dateClosed || null;
    if (data.complaintId !== undefined) record.complaintId = complaintId;
    if (data.caseNumber !== undefined) record._311CaseNumber = caseNumber || null;
    if (data.dateReceived !== undefined) record.dateReceived = data.dateReceived || null;
    for (const field of ['locationType', 'address', 'complaintType'] as const) if (data[field] !== undefined) record[field] = data[field];
    for (const field of ['crossStreet', 'unitNumber', 'blockLot', 'zipCode', 'methodReceived', 'locationId', 'facilityName', 'facilityOwnership', 'facilityContactName', 'facilityContactPhone', 'facilityContactEmail', 'complaintDetails'] as const) if (data[field] !== undefined) record[field] = data[field]?.trim() || null;
    if (data.latitude !== undefined) record.latitude = data.latitude;
    if (data.longitude !== undefined) record.longitude = data.longitude;
    if (data.latitude !== undefined || data.longitude !== undefined) record.geocodeStatus = data.latitude != null && data.longitude != null ? 'Mapped' : 'Needs Pin';
    await zite.complaints.update({ id: data.id, record });
    const updated = await zite.complaints.findOne({ id: data.id, fields: [...complaintFields] });
    if (!updated) throw new ZiteError('NOT_FOUND', 'No such complaint');
    return clientComplaint(updated);
  });

export const archiveComplaint = signedInFn({ method: 'POST', description: 'Soft-archives a complaint as a supervisor' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint');
    await zite.complaints.update({ id: data.id, record: { archived: true, archivedAt: new Date().toISOString(), archivedBy: [context.user.id] } });
  });

export const restoreComplaint = signedInFn({ method: 'POST', description: 'Restores a supervisor-archived complaint' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const existing = await zite.complaints.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such complaint');
    await zite.complaints.update({ id: data.id, record: { archived: false, archivedAt: null, archivedBy: null } });
  });

export const addComplaintNote = signedInFn({ method: 'POST', description: 'Adds a dated field note to an open complaint' })
  .validator(z.object({ complaintId: z.string(), note: z.string().trim().min(1).max(5000) }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const complaint = await zite.complaints.findOne({ id: data.complaintId });
    if (!complaint || complaint.archived || complaint.status === 'Closed') throw new ZiteError('NOT_FOUND', 'Notes can only be added to an open complaint');
    await zite.complaintNotes.create({ record: { noteDate: new Date().toISOString().slice(0, 10), note: data.note, complaint: [complaint.id], author: [context.user.id], noteType: 'Field Note' } });
  });

export const updateComplaintNote = signedInFn({ method: 'POST', description: 'Edits a note written by the technician or managed by a supervisor' })
  .validator(z.object({ id: z.string(), note: z.string().trim().min(1).max(5000) }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const existing = await zite.complaintNotes.findOne({ id: data.id });
    if (!existing) throw new ZiteError('NOT_FOUND', 'No such note');
    const complaintId = [existing.complaint ?? []].flat()[0];
    const complaint = complaintId ? await zite.complaints.findOne({ id: complaintId }) : undefined;
    if (!complaint || complaint.archived) throw new ZiteError('NOT_FOUND', 'No such note');
    if (!await isSupervisor(context.user.email) && ![existing.author ?? []].flat().includes(context.user.id)) throw new ZiteError('FORBIDDEN', 'Only the note author or a supervisor can edit this note');
    await zite.complaintNotes.update({ id: data.id, record: { note: data.note, noteDate: new Date().toISOString().slice(0, 10) } });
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
});

export const createInspectionReport = signedInFn({ method: 'POST', description: 'Records a technician field observation on an assigned complaint' })
  .validator(inspectionInput)
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const complaint = await zite.complaints.findOne({ id: data.complaintId });
    if (!complaint || complaint.archived) throw new ZiteError('NOT_FOUND', 'No such active complaint');
    if (!await canManageComplaint(complaint, context.user)) throw new ZiteError('FORBIDDEN', 'Only the assigned technician or a supervisor can add activity');
    const areaResult = await zite.activityAreas.bulkCreate({ records: [{
      location: data.location.trim(), crossStreet: data.crossStreet?.trim() || null, complaint: [complaint.id],
      locationType: complaint.locationType ?? null, dateObserved: data.dateObserved, latitude: data.latitude ?? null, longitude: data.longitude ?? null,
      zipCode: data.zipCode?.trim() || complaint.zipCode || null,
      details: [data.otherActivity, data.additionalInformation].filter(Boolean).join('\n\n') || null,
      signsObserved: data.noActivityObserved ? [] : data.signsObserved, activityLevel: data.noActivityObserved ? null : data.activityLevel ?? null,
      photos: data.photosOrMaps ?? [], addedBy: [context.user.id], submissionKey: data.submissionKey,
    }], matchOn: ['submissionKey'] });
    const area = areaResult.records[0];
    if (!area) throw new ZiteError('CONFLICT', 'The activity area could not be saved');
    await zite.complaints.update({ id: complaint.id, record: { status: data.noActivityObserved ? 'No Activity' : 'Inspected' } });
    return { activityAreaId: area.id, sent: false, deliveryReason: 'activity_only' as const };
  });

const baitingInput = z.object({
  submissionKey: z.string().uuid(), location: z.string().trim().min(1).max(500), crossStreet: z.string().trim().max(500).optional(), dateObserved: z.string().min(1), complaintId: z.string().trim().max(100).optional(),
  observedRodentActivity: z.array(z.enum(['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows'])).min(1),
  foodAndGarbageSources: z.string().max(5000).optional(), harborageSitesObserved: z.string().max(5000).optional(), additionalInformation: z.string().max(5000).optional(),
  photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).max(3).optional(),
  zipCode: z.string().max(20).optional(), latitude: z.number().finite().optional(), longitude: z.number().finite().optional(),
});

export const createBaitingRequest = signedInFn({ method: 'POST', description: 'Files a sewer-baiting request and sends it to Pestec with copies to staff' })
  .validator(baitingInput)
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const existing = await zite.sewerBaitingRequests.findOne({ filters: { submissionKey: data.submissionKey } });
    if (existing) return { requestId: existing.id, ...(await sendInspectionToPestecRecord(existing.id)) };
    const complaintId = data.complaintId?.trim() || '';
    const complaint = complaintId ? await zite.complaints.findOne({ filters: { complaintId } }) : undefined;
    const saved = await zite.sewerBaitingRequests.create({ record: {
      locationOfSewer: data.location.trim(), crossStreet: data.crossStreet?.trim() || null, dateActivityObserved: data.dateObserved, complaint: complaint ? [complaint.id] : null,
      complaintIdEntered: complaintId || null, observedRodentActivity: data.observedRodentActivity, otherActivity: null,
      foodAndGarbageSources: data.foodAndGarbageSources?.trim() || null, harborageSitesObserved: data.harborageSitesObserved?.trim() || null,
      additionalInformation: data.additionalInformation?.trim() || null, photosOrMaps: data.photosOrMaps ?? [],
      zipCode: data.zipCode?.trim() || complaint?.zipCode || null, latitude: data.latitude ?? null, longitude: data.longitude ?? null,
      requestedBy: [context.user.id], status: 'Not sent', needsResend: false, resendCount: 0,
      lastEditedAt: new Date().toISOString(), submissionKey: data.submissionKey,
    } });
    const delivery = await sendInspectionToPestecRecord(saved.id);
    return { requestId: saved.id, ...delivery };
  });

const activityAreaEditSchema = z.object({
  id: z.string(), location: z.string().trim().min(1).optional(), crossStreet: z.string().optional(), dateObserved: z.string().min(1).optional(),
  details: z.string().optional(), signsObserved: z.array(z.enum(['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'])).optional(),
  activityLevel: z.enum(['', 'Low', 'Moderate', 'High']).optional(), zipCode: z.string().optional(),
});
export const updateActivityArea = signedInFn({ method: 'POST', description: 'Updates an activity area on a complaint assigned to the technician or managed by a supervisor' })
  .validator(activityAreaEditSchema)
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const area = await zite.activityAreas.findOne({ id: data.id });
    if (!area) throw new ZiteError('NOT_FOUND', 'No such activity area');
    const complaintId = [area.complaint ?? []].flat()[0];
    const complaint = complaintId ? await zite.complaints.findOne({ id: complaintId }) : undefined;
    if (!complaint || !await canManageComplaint(complaint, context.user)) throw new ZiteError('FORBIDDEN', 'Only the assigned technician or a supervisor can edit this activity area');
    const record: Record<string, unknown> = {};
    if (data.location !== undefined) record.location = data.location;
    if (data.crossStreet !== undefined) record.crossStreet = data.crossStreet.trim() || null;
    if (data.dateObserved !== undefined) record.dateObserved = data.dateObserved;
    if (data.details !== undefined) record.details = data.details.trim() || null;
    if (data.signsObserved !== undefined) record.signsObserved = data.signsObserved;
    if (data.activityLevel !== undefined) record.activityLevel = data.activityLevel || null;
    if (data.zipCode !== undefined) record.zipCode = data.zipCode.trim() || null;
    await zite.activityAreas.update({ id: data.id, record });
  });

export const deleteActivityArea = signedInFn({ method: 'POST', description: 'Deletes an activity area on a complaint assigned to the technician or managed by a supervisor' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const area = await zite.activityAreas.findOne({ id: data.id });
    if (!area) throw new ZiteError('NOT_FOUND', 'No such activity area');
    const complaintId = [area.complaint ?? []].flat()[0];
    const complaint = complaintId ? await zite.complaints.findOne({ id: complaintId }) : undefined;
    if (!complaint || !await canManageComplaint(complaint, context.user)) throw new ZiteError('FORBIDDEN', 'Only the assigned technician or a supervisor can delete this activity area');
    await zite.activityAreas.delete({ id: data.id });
  });

export const listRequests = signedInFn({ method: 'GET', description: 'Lists sewer baiting requests for the staff team' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    const { records, hasMore } = await zite.sewerBaitingRequests.findAll({ limit: 2000, sort: [{ field: 'createdAt', direction: 'desc' }] });
    return { records: records.map(record => ({ ...toRequestView(record), requestedBy: [record.requestedBy ?? []].flat()[0] ?? '' })), hasMore };
  });

export const updateBaitingRequest = signedInFn({ method: 'POST', description: 'Updates a request filed by the technician or managed by a supervisor' })
  .validator(z.object({
    id: z.string(), locationOfSewer: z.string().trim().min(1).max(500).optional(), crossStreet: z.string().trim().max(500).optional(), dateActivityObserved: z.string().min(1).optional(),
    complaintIdEntered: z.string().max(100).optional(), observedRodentActivity: z.array(z.enum(['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows'])).min(1).optional(),
    foodAndGarbageSources: z.string().max(5000).optional(), harborageSitesObserved: z.string().max(5000).optional(), additionalInformation: z.string().max(5000).optional(),
    photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).max(3).optional(), zipCode: z.string().optional(),
    latitude: z.number().finite().nullable().optional(), longitude: z.number().finite().nullable().optional(),
  }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const request = await zite.sewerBaitingRequests.findOne({ id: data.id });
    if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request');
    if (!requestOwner(request, context.user.id) && !await isSupervisor(context.user.email)) throw new ZiteError('FORBIDDEN', 'Only the requester or a supervisor can edit this request');
    const wasSent = request.status === 'Sent to Pestec';
    const record: Record<string, unknown> = { lastEditedAt: new Date().toISOString(), needsResend: wasSent ? true : request.needsResend };
    if (wasSent) record.resendCount = (request.resendCount ?? 0) + 1;
    for (const field of ['locationOfSewer', 'crossStreet', 'dateActivityObserved', 'observedRodentActivity', 'photosOrMaps', 'latitude', 'longitude'] as const) if (data[field] !== undefined) record[field] = data[field];
    for (const field of ['foodAndGarbageSources', 'harborageSitesObserved', 'additionalInformation', 'zipCode'] as const) if (data[field] !== undefined) record[field] = data[field]?.trim() || null;
    if (data.complaintIdEntered !== undefined) {
      const complaintId = data.complaintIdEntered.trim();
      const complaint = complaintId ? await zite.complaints.findOne({ filters: { complaintId } }) : undefined;
      record.complaintIdEntered = complaintId || null;
      record.complaint = complaint ? [complaint.id] : null;
    }
    await zite.sewerBaitingRequests.update({ id: data.id, record });
  });

export const deleteBaitingRequest = signedInFn({ method: 'POST', description: 'Deletes a request filed by the technician or managed by a supervisor' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const request = await zite.sewerBaitingRequests.findOne({ id: data.id });
    if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request');
    if (!requestOwner(request, context.user.id) && !await isSupervisor(context.user.email)) throw new ZiteError('FORBIDDEN', 'Only the requester or a supervisor can delete this request');
    await zite.sewerBaitingRequests.delete({ id: data.id });
  });

export const sendInspectionToPestec = signedInFn({ method: 'POST', description: 'Sends a saved sewer baiting request to its configured recipients' })
  .validator(z.object({ requestId: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    const request = await zite.sewerBaitingRequests.findOne({ id: data.requestId });
    if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request');
    if (!requestOwner(request, context.user.id) && !await isSupervisor(context.user.email)) throw new ZiteError('FORBIDDEN', 'Only the requester or a supervisor can send this request');
    return sendInspectionToPestecRecord(data.requestId);
  });

export const saveWorkPhone = signedInFn({ method: 'POST', description: 'Saves the signed-in technician’s work phone number' })
  .validator(z.object({ workPhone: z.string().trim().max(40) }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await zite.technicianProfiles.bulkCreate({ records: [{ technician: [context.user.id], workPhone: data.workPhone || null }], matchOn: ['technician'] });
  });

export const listRecipients = signedInFn({ method: 'GET', description: 'Lists Pestec and always-copied email recipients' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    const { records } = await zite.emailRecipients.findAll({ limit: 200, sort: [{ field: 'email', direction: 'asc' }] });
    return records.map(record => ({ id: record.id, email: record.email ?? '', name: record.name ?? '', recipientType: record.recipientType ?? 'Pestec' }));
  });

export const addRecipient = signedInFn({ method: 'POST', description: 'Adds a Pestec or always-copied email recipient as a supervisor' })
  .validator(z.object({ email: z.string().email(), name: z.string().trim().max(120).optional(), recipientType: z.enum(['Pestec', 'Always copied']) }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const email = data.email.trim().toLowerCase();
    if (data.recipientType === 'Pestec' && !email.endsWith('@pestecipm.com')) throw new ZiteError('BAD_REQUEST', 'Use a Pestec address ending in @pestecipm.com');
    await zite.emailRecipients.bulkCreate({ records: [{ email, name: data.name?.trim() || null, recipientType: data.recipientType }], matchOn: ['email'] });
  });

export const removeRecipient = signedInFn({ method: 'POST', description: 'Removes a configured email recipient as a supervisor' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const record = await zite.emailRecipients.findOne({ id: data.id });
    if (!record) throw new ZiteError('NOT_FOUND', 'No such recipient');
    await zite.emailRecipients.delete({ id: data.id });
  });

export const addSupervisor = signedInFn({ method: 'POST', description: 'Adds a supervisor by their signed-in staff email' })
  .validator(z.object({ email: z.string().email(), name: z.string().trim().max(120).optional() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const email = data.email.trim().toLowerCase();
    if (!email.endsWith('@sfdph.org')) throw new ZiteError('BAD_REQUEST', 'Supervisor email must end in @sfdph.org');
    await zite.supervisors.bulkCreate({ records: [{ email, name: data.name?.trim() || null }], matchOn: ['email'] });
  });

export const removeSupervisor = signedInFn({ method: 'POST', description: 'Removes a supervisor while preserving at least one supervisor' })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const { records } = await zite.supervisors.findAll({ limit: 100 });
    if (records.length <= 1) throw new ZiteError('CONFLICT', 'The last supervisor cannot be removed');
    if (!records.some(record => record.id === data.id)) throw new ZiteError('NOT_FOUND', 'No such supervisor');
    await zite.supervisors.delete({ id: data.id });
  });

export const listSupervisors = signedInFn({ method: 'GET', description: 'Lists supervisors for the settings screen' })
  .handler(async ({ context }) => {
    requireStaff(context.user.email);
    await requireSupervisor(context.user.email);
    const { records } = await zite.supervisors.findAll({ limit: 100, sort: [{ field: 'email', direction: 'asc' }] });
    return records.map(({ id, email, name }) => ({ id, email: email ?? '', name: name ?? '' }));
  });
