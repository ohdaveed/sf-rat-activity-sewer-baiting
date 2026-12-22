import { isEmailTestMode, sendOutgoingEmail } from './outgoing-email.server';
import { activityRow, gpsText } from './activity-row';
import { parseSignLevels, signLabels } from './sign-levels';
import { zite, type ComplaintsRecordType, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType, type ComplaintNotesRecordType } from 'zitejs/db';
import type { AttachmentRef, ComplaintSummary } from './reports.types';
import { buildPestecLinkUrl, signPestecLink } from './pestec-link.server';
import { PESTEC_RESPONSE_TARGET_DAYS, sfDayOf } from './pestec-timing';
import { isTestRecipient } from './pestec-recipients';
import { statusAfterPestecSend, sfToday } from './complaint-status.server';
import { parseCatchBasinNotes } from './baiting-logic';

export const cleanAttachments = (files: Array<{ url: string; filename: string; originalName: string; mimeType: string }> = []): AttachmentRef[] => files.map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment', mimeType: file.mimeType }));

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
    signLevels: parseSignLevels(area.signLevels),
    activityLevel: area.activityLevel ?? '',
    photos: cleanAttachments(area.photos ?? []),
    createdAt: area.createdAt ?? '',
    loggedAt: area.loggedAt ? String(area.loggedAt) : area.createdAt ?? '',
    noActivityObserved: Boolean(area.noActivityObserved),
  };
}

/** The logged activity behind a request. */
export async function loadRequestAreas(request: Pick<SewerBaitingRequestsRecordType, 'activityArea'>) {
  const ids = [request.activityArea ?? []].flat();
  const areas = await Promise.all(ids.map(id => zite.activityAreas.findOne({ id })));
  return areas.filter((area): area is ActivityAreasRecordType => Boolean(area));
}

/** What Pestec sees about one logged pin. Notes, photos, technician names and complaints stay out. */
export function toPestecSpot(area: ActivityAreasRecordType) {
  return activityRow({
    dateObserved: area.dateObserved ? String(area.dateObserved) : '',
    loggedAt: area.loggedAt ? new Date(area.loggedAt).toISOString() : '',
    pests: area.pestsObserved ?? [],
    signs: area.signsObserved ?? [],
    signLevels: parseSignLevels(area.signLevels),
    activityLevel: area.activityLevel ?? '',
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    location: area.location ?? '',
    crossStreet: area.crossStreet ?? '',
    zipCode: area.zipCode ?? '',
  });
}

export function toRequestView(request: SewerBaitingRequestsRecordType) {
  return {
    id: request.id,
    locationOfSewer: request.locationOfSewer ?? '',
    dateActivityObserved: request.dateActivityObserved ?? '',
    observedRodentActivity: request.observedRodentActivity ?? [],
    signLevels: parseSignLevels(request.signLevels),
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
    demoSentAt: request.demoSentAt ? String(request.demoSentAt) : '',
    needsResend: Boolean(request.needsResend),
    createdAt: request.createdAt ?? '',
    requestNumber: request.requestNumber ?? '',
    pestecStatus: request.pestecStatus ?? '',
    pestecLinkVersion: Number(request.pestecLinkVersion ?? 1),
    pestecLinkExpiresAt: request.pestecLinkExpiresAt ? String(request.pestecLinkExpiresAt) : '',
    firstPestecResponseAt: request.firstPestecResponseAt ? String(request.firstPestecResponseAt) : '',
    lastPestecVisitAt: request.lastPestecVisitAt ? String(request.lastPestecVisitAt) : '',
    emailFirstOpenedAt: request.emailFirstOpenedAt ? String(request.emailFirstOpenedAt) : '',
    acknowledgedAt: request.acknowledgedAt ? String(request.acknowledgedAt) : '',
  };
}

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Pestec replies go to the "Pestec replies" address in Settings (David Arrizon at launch).
// Zite allows one reply-to address, so the requesting technician is copied (Cc) instead.
const PESTEC_REPLY_TO_FALLBACK = 'david.arrizon@sfdph.org';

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
  // The year in San Francisco, so a request made on the evening of Dec 31 keeps that year.
  const year = sfDayOf(String(row.created_at ?? new Date().toISOString())).slice(0, 4);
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

async function findRequesterInfo(requestedBy: string | string[] | undefined) {
  const userId = [requestedBy ?? []].flat()[0];
  if (!userId) return { name: '', email: undefined as string | undefined, workPhone: '' };
  try {
    const [usersRes, profilesRes] = await Promise.all([
      zite.auth.findAllUsers({ appIds: ['4zm1c9duzo'], filters: { id: userId }, limit: 1 }),
      zite.technicianProfiles.findAll({ filters: { technician: userId }, limit: 1 }),
    ]);
    const user = usersRes.records[0];
    return {
      name: user?.name?.trim() || '',
      email: user?.email?.trim() || undefined,
      workPhone: profilesRes.records[0]?.workPhone?.trim() || '',
    };
  } catch (error) {
    console.error('Could not look up the requesting technician for the Pestec email.', error);
    return { name: '', email: undefined as string | undefined, workPhone: '' };
  }
}

export async function sendInspectionToPestecRecord(requestId: string) {
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) return { sent: false, reason: 'missing_report' as const };
  if (request.status === 'Sent to Pestec' && !request.needsResend) {
    return { sent: false, reason: 'already_sent' as const };
  }
  // A pin logged without signs still counts as activity. Records without a group predate that rule.
  const activity = (await loadRequestAreas(request)).filter(area => !area.noActivityObserved);
  if (!(request.pestsObserved?.length || request.observedRodentActivity?.length || activity.some(area => area.groupKey))) {
    return { sent: false, reason: 'no_activity' as const };
  }

  const [complaintRecords, recipients, alwaysCopiedRes, requester, replyTo, requestNumber, link] = await Promise.all([
    Promise.all([...new Set([request.complaint ?? []].flat())].map(id => zite.complaints.findOne({ id }))),
    zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100 }),
    zite.emailRecipients.findAll({ filters: { recipientType: 'Always copied' }, limit: 100 }),
    findRequesterInfo(request.requestedBy),
    pestecReplyTo(),
    ensureRequestNumber(request),
    pestecLinkFor(request),
  ]);
  const saved = recipients.records.map(item => item.email?.trim()).filter((email): email is string => Boolean(email));
  // While a test address is saved, referrals go only there, so a test never reaches Pestec.
  const testRecipients = saved.filter(isTestRecipient);
  const emails = testRecipients.length ? testRecipients : saved;
  // A test send (Mailtrap test mode, or a test address) never counts as sent: the request stays
  // "Not sent", no 14-day clock starts, and it can still be sent to Pestec for real later.
  const testMode = isEmailTestMode();
  const isTestSend = testMode || testRecipients.length > 0;
  if (!emails.length) return { sent: false, reason: 'no_recipient' as const };
  const toLower = new Set(emails.map(email => email.toLowerCase()));
  const ccSet = new Map<string, string>();
  for (const row of alwaysCopiedRes.records) {
    const addr = row.email?.trim();
    if (addr && !toLower.has(addr.toLowerCase())) ccSet.set(addr.toLowerCase(), addr);
  }
  if (requester.email && !toLower.has(requester.email.toLowerCase())) {
    ccSet.set(requester.email.toLowerCase(), requester.email);
  }
  const cc = ccSet.size ? [...ccSet.values()] : undefined;

  const complaints = complaintRecords.filter(complaint => complaint !== undefined);
  const pests = (request.pestsObserved ?? []).join(', ') || 'Not specified';
  const signs = signLabels(request.observedRodentActivity ?? [], parseSignLevels(request.signLevels)).join(', ') || 'None recorded';
  const catchBasin = parseCatchBasinNotes(request.otherActivity);
  const catchBasinSummary = [
    catchBasin.cockroachesInCatchBasin ? 'Cockroaches in catch basin' : '',
    catchBasin.mosquitoLarvaeInCatchBasin ? 'Mosquito larvae in catch basin' : '',
  ]
    .filter(Boolean)
    .join(', ');
  const requesterLine = [requester.name, requester.email, requester.workPhone].filter(Boolean).join(' · ');
  const lat = request.latitude ?? null;
  const lng = request.longitude ?? null;
  const hasPin = lat !== null && lng !== null;
  const locationLine = [request.locationOfSewer, request.crossStreet ? `Cross street: ${request.crossStreet}` : '', request.zipCode]
    .filter(Boolean)
    .join(' · ');
  const allRows: Array<[string, string | number]> = [
    ['Request number', requestNumber],
    ['Requested by', requesterLine],
    ['Complaint ID', complaints.map(item => item.complaintId).filter(Boolean).join(', ') || (request.complaintIdEntered ?? '')],
    ['311 Case #', complaints.map(item => item._311CaseNumber).filter(Boolean).join(', ')],
    ['Location', locationLine || (request.locationOfSewer ?? '')],
    ['GPS', hasPin ? `${lat}, ${lng}` : ''],
    ['Date observed', request.dateActivityObserved ?? ''],
    ['Pests observed', pests],
    ['Signs observed', signs],
    ['Catch basin observations', catchBasinSummary],
    ['Overall activity level', request.activityLevel ?? ''],
    ['Tree wells with activity', request.treeWellsWithActivity ?? ''],
    ['Catch basins with activity', request.catchBasinsWithActivity ?? ''],
    ['Food or garbage sources', request.foodAndGarbageSources ?? ''],
    ['Harborage sites', request.harborageSitesObserved ?? ''],
    ['Other activity', catchBasin.otherActivityNote],
    ['Additional information', request.additionalInformation ?? ''],
  ];
  const rows = allRows.filter(([, value]) => String(value).trim().length > 0);
  const mapUrl = hasPin ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : '';
  const cell = (label: string, value: string | number) => label === 'GPS' && mapUrl
    ? `${escapeHtml(value)}<br><a href="${escapeHtml(mapUrl)}">Open in Google Maps</a>`
    : escapeHtml(value);
  const tableRows = rows.map(([label, value]) => `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #e5e7eb;font-size:14px;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:9px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${cell(label, value)}</td></tr>`).join('');
  const spotCell = 'padding:9px 12px 9px 0;border-bottom:1px solid #e5e7eb;font-size:13px;vertical-align:top;text-align:left;';
  const spotRow = (tag: 'th' | 'td', values: string[]) => `<tr>${values.map(value => `<${tag} style="${spotCell}">${value}</${tag}>`).join('')}</tr>`;
  const spotRows = activity.map(toPestecSpot).map(spot => {
    const gps = gpsText(spot);
    return spotRow('td', [
      ...[spot.date, spot.time || '-', spot.activity, spot.severity || 'Not recorded'].map(escapeHtml),
      gps ? `<a href="https://www.google.com/maps/search/?api=1&amp;query=${spot.latitude},${spot.longitude}">${gps}</a>` : '-',
      escapeHtml(spot.address),
    ]);
  });
  const spotTable = activity.length
    ? `<h2 style="margin:24px 0 6px;font-size:17px;">Activity at this location (${activity.length})</h2><table width="100%" cellpadding="0" cellspacing="0" border="0">${spotRow('th', ['Date', 'Time', 'Activity', 'Severity', 'GPS', 'Address'])}${spotRows.join('')}</table>`
    : '';
  const attachments = (request.photosOrMaps ?? []).map(file => ({ filename: file.filename || file.originalName || 'activity-photo', url: file.url, contentType: file.mimeType }));
  const isUpdateResend = Boolean(request.needsResend && request.sentToPestecAt);
  const subjectPrefix = `${testRecipients.length && !testMode ? '[Demo] ' : ''}${isUpdateResend ? '[UPDATED] ' : ''}`;
  const subjectLocation = [request.locationOfSewer, request.zipCode].filter(Boolean).join(', ')
    || complaints[0]?.complaintId
    || request.complaintIdEntered?.trim()
    || 'New report';

  try {
    const result = await sendOutgoingEmail({
      to: emails,
      cc,
      replyTo,
      subject: `${subjectPrefix}Sewer baiting request ${requestNumber}: ${subjectLocation}`,
      html: `<h1 style="margin:0 0 10px;font-size:22px;">${isUpdateResend ? 'Updated sewer baiting request' : 'Sewer baiting request'}</h1><p style="margin:0 0 20px;">Rodent and pest activity observed during a field investigation.</p>${link ? pestecActions(link.url, link.expiresAt) : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${tableRows}</table>${spotTable}<p style="margin:18px 0 0;font-size:13px;">This report contains field activity only. Complainant identity and contact details are not included.</p>`,
      attachments,
      // Test sends get their own key, so a later real send is never taken for a repeat of one.
      idempotencyKey: isTestSend ? `pestec-test-${request.id}-${Date.now()}` : `pestec-${request.id}-${request.resendCount ?? 0}`,
    });
    if (!result.success) {
      console.error('Pestec activity email was not accepted by the sender.', result.warnings ?? []);
      return { sent: false, reason: 'send_failed' as const };
    }
    if (result.warnings?.length) console.warn('Pestec email warnings:', result.warnings);
    if (isTestSend) {
      // A test send is not a Pestec referral: no Sent status, no 14-day clock, no complaint status change.
      // Record when it went so staff can see it, and keep the link details so the test email's form link works.
      await zite.sewerBaitingRequests.update({
        id: request.id,
        record: {
          demoSentAt: new Date().toISOString(),
          ...(link ? { pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt } : {}),
        },
      });
      return { sent: false, reason: 'test_inbox' as const };
    }
    await zite.sewerBaitingRequests.update({
      id: request.id,
      record: {
        status: 'Sent to Pestec', sentToPestecAt: new Date().toISOString(), needsResend: false, resendCount: (request.resendCount ?? 0) + 1,
        pestecStatus: request.pestecStatus || 'Awaiting Pestec',
        ...(link ? { pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt } : {}),
      },
    });
    // Every linked complaint becomes Request Sent, unless it is already Closed (spec 4.5). The email has gone
    // out by now, so a complaint that fails to update is logged instead of reported as a failed send.
    const authorId = [request.requestedBy ?? []].flat()[0];
    await Promise.all(complaints.map(async complaint => {
      try {
        const next = statusAfterPestecSend(complaint.status);
        if (complaint.status !== next) await zite.complaints.update({ id: complaint.id, record: { status: next } });
        await zite.complaintNotes.create({
          record: {
            noteDate: sfToday(),
            note: isUpdateResend
              ? `Updated sewer baiting request ${requestNumber} resent to Pestec (${request.locationOfSewer || 'location recorded'}).`
              : `Sewer baiting request ${requestNumber} emailed to Pestec (${request.locationOfSewer || 'location recorded'}).`,
            complaint: [complaint.id],
            author: authorId ? [authorId] : null,
            noteType: 'System',
          },
        });
      } catch (error) {
        console.error(`Request ${requestNumber} was sent, but complaint ${complaint.id} was not updated.`, error);
      }
    }));
    return { sent: true, reason: 'sent' as const };
  } catch (error) {
    console.error('Failed to send a Pestec inspection email.', error);
    return { sent: false, reason: 'send_failed' as const };
  }
}

const sfDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));

/**
 * The email's two actions on the same signed link: Confirm receipt now (records Acknowledged At),
 * then Report treatment results after baiting. Opening either one records Email First Opened At.
 */
function pestecActions(url: string, expiresAt: string) {
  const dueBy = sfDay(new Date(Date.now() + PESTEC_RESPONSE_TARGET_DAYS * 86_400_000).toISOString());
  const confirmUrl = `${url}&confirm=1`;
  return `<p style="margin:0 0 12px;font-size:15px;"><strong>Please treat this location within ${PESTEC_RESPONSE_TARGET_DAYS} days, by ${escapeHtml(dueBy)}.</strong></p>`
    + `<p style="margin:0 0 8px;font-size:15px;"><strong>1. Confirm receipt now</strong> so DPH knows you have this request.</p>`
    + `<div style="text-align:left;padding:0 0 16px;"><a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:10px 18px;border:2px solid #1f5f4f;border-radius:8px;color:#1f5f4f;font-weight:600;text-decoration:none;">Confirm receipt</a></div>`
    + `<p style="margin:0 0 8px;font-size:15px;"><strong>2. After you treat</strong>, report bait used, obstructions and any mosquito activity. Use the same button for every visit, including pulse baiting.</p>`
    + `<div style="text-align:left;padding:0 0 8px;"><a class="button" href="${escapeHtml(url)}">Report treatment results</a></div>`
    + `<p style="margin:0 0 22px;font-size:13px;">Both buttons work until ${escapeHtml(sfDay(expiresAt))} and only for this request. No sign-in needed.</p>`;
}
