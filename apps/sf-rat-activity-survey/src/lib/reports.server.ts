import { Email } from 'zitejs/email';
import { zite, type ComplaintsRecordType, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType, type ComplaintNotesRecordType } from 'zitejs/db';
import type { AttachmentRef, ComplaintSummary } from './reports.types';

const cleanAttachments = (files: Array<{ url: string; filename: string; originalName: string; mimeType: string }> = []): AttachmentRef[] => files.map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment', mimeType: file.mimeType }));

export function toComplaintSummary(record: ComplaintsRecordType): ComplaintSummary {
  return {
    id: record.id,
    complaintId: record.complaintId ?? '',
    caseNumber: record._311CaseNumber ?? '',
    locationId: record.locationId ?? '',
    dateReceived: record.dateReceived ?? '',
    locationType: record.locationType ?? '',
    address: record.address ?? '',
    crossStreet: record.crossStreet ?? '',
    unitNumber: record.unitNumber ?? '',
    blockLot: record.blockLot ?? '',
    zipCode: record.zipCode ?? '',
    latitude: record.latitude ?? null,
    longitude: record.longitude ?? null,
    complaintType: record.complaintType ?? '',
    methodReceived: record.methodReceived ?? '',
    facilityName: record.facilityName ?? '',
    facilityOwnership: record.facilityOwnership ?? '',
    facilityContactName: record.facilityContactName ?? '',
    facilityContactPhone: record.facilityContactPhone ?? '',
    facilityContactEmail: record.facilityContactEmail ?? '',
    assignedProgram: record.assignedProgram ?? '',
    assignedInspector: [record.assignedInspector ?? []].flat().filter(Boolean) as string[],
    dateAssigned: record.dateAssigned ?? '',
    complaintDetails: record.complaintDetails ?? '',
    status: record.status ?? 'Open',
    dateClosed: record.dateClosed ?? '',
    geocodeStatus: record.geocodeStatus ?? '',
    sourceDocuments: cleanAttachments(record.sourceDocuments ?? []),
    archived: Boolean(record.archived),
    createdAt: record.createdAt ?? '',
  };
}

export function toNoteView(note: ComplaintNotesRecordType) {
  return { id: note.id, noteDate: note.noteDate ?? '', note: note.note ?? '', noteType: note.noteType ?? 'Field Note', createdAt: note.createdAt ?? '', authorId: [note.author ?? []].flat()[0] ?? '' };
}

export function toActivityView(area: ActivityAreasRecordType) {
  return {
    id: area.id,
    location: area.location ?? '',
    crossStreet: area.crossStreet ?? '',
    locationType: area.locationType ?? '',
    zipCode: area.zipCode ?? '',
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    details: area.details ?? '',
    signsObserved: area.signsObserved ?? [],
    activityLevel: area.activityLevel ?? '',
    photos: cleanAttachments(area.photos ?? []),
    createdAt: area.createdAt ?? '',
    dateObserved: area.dateObserved ?? '',
  };
}

export function toRequestView(request: SewerBaitingRequestsRecordType) {
  return {
    id: request.id,
    locationOfSewer: request.locationOfSewer ?? '',
    crossStreet: request.crossStreet ?? '',
    dateActivityObserved: request.dateActivityObserved ?? '',
    complaintIdEntered: request.complaintIdEntered ?? '',
    observedRodentActivity: request.observedRodentActivity ?? [],
    pestsObserved: request.pestsObserved ?? [],
    otherActivity: request.otherActivity ?? '',
    treeWellsWithActivity: request.treeWellsWithActivity ?? null,
    catchBasinsWithActivity: request.catchBasinsWithActivity ?? null,
    activityLevel: request.activityLevel ?? '',
    foodAndGarbageSources: request.foodAndGarbageSources ?? '',
    harborageSitesObserved: request.harborageSitesObserved ?? '',
    additionalInformation: request.additionalInformation ?? '',
    photosOrMaps: cleanAttachments(request.photosOrMaps ?? []),
    zipCode: request.zipCode ?? '',
    latitude: request.latitude ?? null,
    longitude: request.longitude ?? null,
    status: request.status ?? 'Not sent',
    sentToPestecAt: request.sentToPestecAt ?? '',
    needsResend: Boolean(request.needsResend),
    createdAt: request.createdAt ?? '',
  };
}

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export async function sendInspectionToPestecRecord(requestId: string) {
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) return { sent: false, reason: 'missing_report' as const };
  if (request.status === 'Sent to Pestec' && !request.needsResend) {
    return { sent: false, reason: 'already_sent' as const };
  }
  if (!(request.pestsObserved?.length || request.observedRodentActivity?.length)) {
    return { sent: false, reason: 'no_activity' as const };
  }

  const [complaintLink, recipients, copies] = await Promise.all([
    Promise.resolve([request.complaint ?? []].flat()[0] as string | undefined),
    zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100 }),
    zite.emailRecipients.findAll({ filters: { recipientType: 'Always copied' }, limit: 100 }),
  ]);
  const emails = recipients.records.map(item => item.email?.trim()).filter((email): email is string => Boolean(email));
  if (!emails.length) return { sent: false, reason: 'no_recipient' as const };
  const requesterId = [request.requestedBy ?? []].flat()[0];
  const requesterLookup = requesterId ? await zite.sql({ query: 'SELECT "name", "email" FROM "ziteUsers" WHERE id = $1 LIMIT 1', params: [requesterId] }) : null;
  const requesterEmail = String(requesterLookup?.rows[0]?.email ?? '').trim();
  const requesterName = String(requesterLookup?.rows[0]?.name ?? '').trim();
  const ccCandidates = [...copies.records.map(item => item.email?.trim() ?? ''), requesterEmail].filter(Boolean);
  const ccEmails = ccCandidates.filter((email, index, all) => !emails.some(to => to.toLowerCase() === email.toLowerCase()) && all.findIndex(value => value.toLowerCase() === email.toLowerCase()) === index);
  const complaint = complaintLink ? await zite.complaints.findOne({ id: complaintLink }) : undefined;
  const coords = request.latitude != null && request.longitude != null ? `${request.latitude}, ${request.longitude}` : '';
  const mapUrl = coords ? `https://www.google.com/maps?q=${encodeURIComponent(coords)}` : '';
  const fileNames = (request.photosOrMaps ?? []).map(file => file.originalName || file.filename).join(', ');
  const signs = (request.observedRodentActivity ?? []).join(', ');
  const allRows: Array<[string, string | number]> = [
    ['Location of Sewer', request.locationOfSewer ?? ''],
    ['Second Street', request.crossStreet ?? ''],
    ['Date Rodent Activity Was Observed', request.dateActivityObserved ?? ''],
    ['Complaint ID (if applicable)', complaint?.complaintId ?? request.complaintIdEntered ?? ''],
    ['Observed Rodent Activity', signs],
    ['Food and Garbage Sources', request.foodAndGarbageSources ?? ''],
    ['Harborage Sites Observed', request.harborageSitesObserved ?? ''],
    ['Additional Information', request.additionalInformation ?? ''],
    ['Upload Photos or Maps', fileNames],
    ['ZIP Code', request.zipCode ?? complaint?.zipCode ?? ''],
    ['Complaint 311 Case #', complaint?._311CaseNumber ?? ''],
    ['Complaint Location Type', complaint?.locationType ?? ''],
    ['Complaint Address', complaint?.address ?? ''],
    ['GPS coordinates', coords],
    ['Google Maps pin', mapUrl],
    ['Requested by', requesterName || requesterEmail],
    ['Activity level', request.activityLevel ?? ''],
    ['Tree wells with activity', request.treeWellsWithActivity ?? ''],
    ['Catch basins with activity', request.catchBasinsWithActivity ?? ''],
  ];
  const rows = allRows.filter(([, value]) => String(value).trim().length > 0);
  const tableRows = rows.map(([label, value]) => {
    const cell = label === 'Google Maps pin' ? `<a href="${escapeHtml(value)}">Open map pin</a>` : escapeHtml(value);
    return `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${escapeHtml(label)}</td><td style="padding:9px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${cell}</td></tr>`;
  }).join('');
  const attachments = (request.photosOrMaps ?? []).map(file => ({ filename: file.filename || file.originalName || 'inspection-photo', url: file.url, contentType: file.mimeType }));

  try {
    const result = await Email.send({
      to: emails,
      cc: ccEmails.length ? ccEmails : undefined,
      subject: `Sewer baiting request — ${complaint?.complaintId ?? request.complaintIdEntered ?? 'New request'}`,
      html: `<div style="display:none;max-height:0;overflow:hidden;">A sewer baiting request is ready for review.</div><h1 style="margin:0 0 10px;font-size:22px;">Sewer baiting request</h1><p style="margin:0 0 20px;">A technician submitted a field request for Pestec Pest Control.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${tableRows}</table><p style="margin:18px 0 0;font-size:13px;">Complainant name and contact details are not included.</p>`,
      attachments,
      idempotencyKey: `pestec-${request.id}-${request.resendCount ?? 0}`,
      lang: 'en',
      layout: 'plain',
    });
    if (!result.success) {
      console.error('Pestec activity email was not accepted by the sender.', result.warnings ?? []);
      return { sent: false, reason: 'send_failed' as const };
    }
    if (result.warnings?.length) console.warn('Pestec email warnings:', result.warnings);
    await zite.sewerBaitingRequests.update({
      id: request.id,
      record: { status: 'Sent to Pestec', sentToPestecAt: new Date().toISOString(), needsResend: false, resendCount: (request.resendCount ?? 0) + 1 },
    });
    if (complaintLink) await zite.complaints.update({ id: complaintLink, record: { status: 'Request Sent' } });
    return { sent: true, reason: 'sent' as const };
  } catch (error) {
    console.error('Failed to send a Pestec inspection email.', error);
    return { sent: false, reason: 'send_failed' as const };
  }
}
