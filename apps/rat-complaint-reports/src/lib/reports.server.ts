import { Email } from 'zitejs/email';
import { zite, type ComplaintsRecordType, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType, type ComplaintNotesRecordType } from 'zitejs/db';
import type { AttachmentRef, ComplaintSummary } from './reports.types';
import { buildPestecLinkUrl, signPestecLink } from './pestec-link.server';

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
    censusTract: record.censusTract ?? '',
    zipCode: record.zipCode ?? '',
    latitude: record.latitude ?? null,
    longitude: record.longitude ?? null,
    complaintType: record.complaintType ?? '',
    methodReceived: record.methodReceived ?? '',
    facilityName: record.facilityName ?? '',
    facilityWebsite: record.facilityWebsite ?? '',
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
  return { id: note.id, noteDate: note.noteDate ?? '', note: note.note ?? '', noteType: note.noteType ?? 'Field Note', createdAt: note.createdAt ?? '' };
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
  };
}

export function toRequestView(request: SewerBaitingRequestsRecordType) {
  return {
    id: request.id,
    locationOfSewer: request.locationOfSewer ?? '',
    dateActivityObserved: request.dateActivityObserved ?? '',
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
    sentToPestecAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '',
    needsResend: Boolean(request.needsResend),
    createdAt: request.createdAt ?? '',
    requestNumber: request.requestNumber ?? '',
    pestecStatus: request.pestecStatus ?? '',
    pestecLinkVersion: Number(request.pestecLinkVersion ?? 1),
    pestecLinkExpiresAt: request.pestecLinkExpiresAt ? String(request.pestecLinkExpiresAt) : '',
    firstPestecResponseAt: request.firstPestecResponseAt ? String(request.firstPestecResponseAt) : '',
    lastPestecVisitAt: request.lastPestecVisitAt ? String(request.lastPestecVisitAt) : '',
  };
}

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Pestec replies go to the "Pestec replies" address in Settings (Nader Shatara at launch).
// Zite allows one reply-to address, so the requesting technician is copied (Cc) instead.
const PESTEC_REPLY_TO_FALLBACK = 'nader.shatara@sfdph.org';

/** The external Pestec Treatment Report app (8egyt2wsfk). Change this if the app gets a custom domain. */
export const PESTEC_FORM_URL = 'https://8egyt2wsfk.zite.so';
/** How long a Pestec link works after the first send: an initial visit plus pulse visits. */
const PESTEC_LINK_DAYS = 120;

async function pestecReplyTo() {
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec replies' }, limit: 5 });
  return records.map(record => record.email?.trim()).find((email): email is string => Boolean(email)) ?? PESTEC_REPLY_TO_FALLBACK;
}

/** Gives a request its readable number (SBR-year-sequence) the first time it is needed. */
export async function ensureRequestNumber(request: SewerBaitingRequestsRecordType) {
  if (request.requestNumber?.trim()) return request.requestNumber.trim();
  const { rows } = await zite.sql({ query: `SELECT autonumber_id, created_at FROM "SewerBaitingRequests" WHERE id = $1`, params: [request.id] });
  const row = rows[0];
  if (!row) throw new Error('Baiting request not found when numbering it');
  const year = new Date(String(row.created_at ?? new Date().toISOString())).getUTCFullYear();
  const number = `SBR-${year}-${String(row.autonumber_id).padStart(5, '0')}`;
  await zite.sewerBaitingRequests.update({ id: request.id, record: { requestNumber: number } });
  return number;
}

/**
 * The signed "Report treatment results" link for a request. Resends reuse the same version and
 * expiry, so the link Pestec already has keeps working; Revoke link bumps the version.
 * Returns null, and the email goes out without the button, until ZITE_PESTEC_LINK_SECRET is set.
 */
async function pestecLinkFor(request: SewerBaitingRequestsRecordType) {
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  if (!secret || secret.length < 32) {
    console.warn('ZITE_PESTEC_LINK_SECRET is not set (or shorter than 32 characters); the Pestec email goes out without the Report treatment results button.');
    return null;
  }
  const version = Number(request.pestecLinkVersion ?? 1) || 1;
  const storedExpiry = request.pestecLinkExpiresAt ? new Date(String(request.pestecLinkExpiresAt)) : null;
  const expiresAt = storedExpiry && storedExpiry.getTime() > Date.now() ? storedExpiry : new Date(Date.now() + PESTEC_LINK_DAYS * 86_400_000);
  const exp = Math.floor(expiresAt.getTime() / 1000);
  const sig = await signPestecLink(secret, request.id, version, exp);
  return { url: buildPestecLinkUrl(PESTEC_FORM_URL, { requestId: request.id, v: version, exp, sig }), version, expiresAt: new Date(exp * 1000).toISOString() };
}

async function findRequesterEmail(requestedBy: string | string[] | undefined) {
  const userId = [requestedBy ?? []].flat()[0];
  if (!userId) return undefined;
  try {
    const { records } = await zite.auth.findAllUsers({ appIds: ['4zm1c9duzo'], filters: { id: userId }, limit: 1 });
    return records[0]?.email?.trim() || undefined;
  } catch (error) {
    console.error('Could not look up the requesting technician for the Pestec email Cc.', error);
    return undefined;
  }
}

export async function sendInspectionToPestecRecord(requestId: string) {
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) return { sent: false, reason: 'missing_report' as const };
  if (request.status === 'Sent to Pestec' && !request.needsResend) {
    return { sent: false, reason: 'already_sent' as const };
  }
  if (!(request.pestsObserved?.length || request.observedRodentActivity?.length)) {
    return { sent: false, reason: 'no_activity' as const };
  }

  const [complaintLink, recipients, requesterEmail, replyTo, requestNumber, link] = await Promise.all([
    Promise.resolve([request.complaint ?? []].flat()[0] as string | undefined),
    zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100 }),
    findRequesterEmail(request.requestedBy),
    pestecReplyTo(),
    ensureRequestNumber(request),
    pestecLinkFor(request),
  ]);
  const emails = recipients.records.map(item => item.email?.trim()).filter((email): email is string => Boolean(email));
  if (!emails.length) return { sent: false, reason: 'no_recipient' as const };
  const toLower = new Set(emails.map(email => email.toLowerCase()));
  const cc = requesterEmail && !toLower.has(requesterEmail.toLowerCase()) ? [requesterEmail] : undefined;

  const complaint = complaintLink ? await zite.complaints.findOne({ id: complaintLink }) : undefined;
  const pests = (request.pestsObserved ?? []).join(', ') || 'Not specified';
  const signs = (request.observedRodentActivity ?? []).join(', ') || 'None recorded';
  const allRows: Array<[string, string | number]> = [
    ['Request number', requestNumber],
    ['Complaint ID', complaint?.complaintId ?? request.complaintIdEntered ?? ''],
    ['Location', request.locationOfSewer ?? ''],
    ['Date observed', request.dateActivityObserved ?? ''],
    ['Pests observed', pests],
    ['Signs observed', signs],
    ['Activity level', request.activityLevel ?? ''],
    ['Tree wells with activity', request.treeWellsWithActivity ?? ''],
    ['Catch basins with activity', request.catchBasinsWithActivity ?? ''],
    ['Food or garbage sources', request.foodAndGarbageSources ?? ''],
    ['Harborage sites', request.harborageSitesObserved ?? ''],
    ['Other activity', request.otherActivity ?? ''],
    ['Additional inspection information', request.additionalInformation ?? ''],
  ];
  const rows = allRows.filter(([, value]) => String(value).trim().length > 0);
  const tableRows = rows.map(([label, value]) => `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${escapeHtml(label)}</td><td style="padding:9px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${escapeHtml(value)}</td></tr>`).join('');
  const attachments = (request.photosOrMaps ?? []).map(file => ({ filename: file.filename || file.originalName || 'inspection-photo', url: file.url, contentType: file.mimeType }));

  try {
    const result = await Email.send({
      to: emails,
      cc,
      replyTo,
      subject: `Pest activity inspection ${requestNumber} — ${complaint?.complaintId || request.complaintIdEntered?.trim() || 'New report'}`,
      html: `<h1 style="margin:0 0 10px;font-size:22px;">Technician inspection report</h1><p style="margin:0 0 20px;">Rodent and pest activity observed during a field investigation.</p>${link ? reportButton(link.url, link.expiresAt) : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${tableRows}</table><p style="margin:18px 0 0;font-size:13px;">This report contains inspection activity only. Complainant identity and contact details are not included.</p>`,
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
      record: {
        status: 'Sent to Pestec', sentToPestecAt: new Date().toISOString(), needsResend: false, resendCount: (request.resendCount ?? 0) + 1,
        pestecStatus: request.pestecStatus || 'Awaiting Pestec',
        ...(link ? { pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt } : {}),
      },
    });
    if (complaintLink) await zite.complaints.update({ id: complaintLink, record: { status: 'Request Sent' } });
    return { sent: true, reason: 'sent' as const };
  } catch (error) {
    console.error('Failed to send a Pestec inspection email.', error);
    return { sent: false, reason: 'send_failed' as const };
  }
}

const sfDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));

/** The email's one action: Pestec reports bait, obstructions and mosquitoes for this request. */
function reportButton(url: string, expiresAt: string) {
  return `<p style="margin:0 0 12px;font-size:15px;"><strong>After you treat this location</strong>, report bait used, obstructions and any mosquito activity with the button below. Use the same button for every visit, including pulse baiting.</p><div style="text-align:left;padding:0 0 8px;"><a class="button" href="${escapeHtml(url)}">Report treatment results</a></div><p style="margin:0 0 22px;font-size:13px;">The button works until ${escapeHtml(sfDay(expiresAt))} and only for this request. No sign-in needed.</p>`;
}
