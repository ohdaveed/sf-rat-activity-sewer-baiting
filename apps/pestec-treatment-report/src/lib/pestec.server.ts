import { ZiteError } from 'zitejs/start';
import { zite, type SewerBaitingRequestsRecordType } from 'zitejs/db';
import { isRatActivity } from './rat-activity';
import { sendOutgoingEmail } from './outgoing-email.server';
import { verifyPestecSignature } from './pestec-link.server';
import { loadPestecStatus } from './pestec-status.server';
import { signLabels } from './sign-levels';
import { formatFullDay } from './dates';

import { addDays, areaInstruction, FORM_VERSION, type LinkParams, mosquitoFound, OTHER_PRODUCT, placedSource, RESPONSE_TARGET_DAYS, sfDate, sfToday, structureLabel, structuresToTreat, type Submission, submissionSchema } from './pestec-form';

// Everything Pestec can reach goes through this file. Public functions never read complainant
// fields, complaint details, notes or source documents: only the fields in toPublicRequest.

const INTERNAL_APP_ID = '4zm1c9duzo';
/** Opens one baiting request in the staff app. Staff sign in first. */
const staffButton = (requestId: string) => `<div style="text-align:left;padding:16px 0 0;"><a class="button" href="https://${INTERNAL_APP_ID}.zite.so/baiting-requests/${encodeURIComponent(requestId)}">Open in the app</a></div>`;
/** Used only when Settings has no "Pestec replies" address. */
const FALLBACK_DPH_CONTACT = 'david.arrizon@sfdph.org';
const UPLOAD_HOSTS = ['https://uploads.zite.com/', 'https://eu-uploads.zite.com/'];

export type LinkCheck =
  | { ok: true; request: SewerBaitingRequestsRecordType }
  | { ok: false; reason: 'invalid' | 'expired' | 'not_configured' };

function linkSecret() {
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

/** Checks the signature before reading anything, then the expiry and the request's current link version. */
export async function checkLink(link: LinkParams): Promise<LinkCheck> {
  const secret = linkSecret();
  if (!secret) {
    console.error('ZITE_PESTEC_LINK_SECRET is missing or shorter than 32 characters; Pestec links cannot be checked.');
    return { ok: false, reason: 'not_configured' };
  }
  if (!(await verifyPestecSignature(secret, link))) return { ok: false, reason: 'invalid' };
  if (link.exp * 1000 < Date.now()) return { ok: false, reason: 'expired' };
  const request = await zite.sewerBaitingRequests.findOne({ id: link.requestId });
  if (!request) return { ok: false, reason: 'invalid' };
  if (Number(request.pestecLinkVersion ?? 1) !== link.v) return { ok: false, reason: 'expired' };
  return { ok: true, request };
}

export async function requireLink(link: LinkParams) {
  const check = await checkLink(link);
  if (!check.ok) {
    throw new ZiteError({
      code: check.reason === 'not_configured' ? 'BAD_REQUEST' : 'FORBIDDEN',
      message: `Pestec link refused: ${check.reason}`,
      userFacingMessage: 'This link has expired or is no longer valid. Reply to the baiting request email to ask DPH for a new one.',
    });
  }
  return check.request;
}

export const requestLabel = (request: SewerBaitingRequestsRecordType) => request.requestNumber?.trim() || 'DPH baiting request';

/** The only request fields the public form ever sees: a subset of what the baiting request email already sends. */
export function toPublicRequest(request: SewerBaitingRequestsRecordType) {
  const sentOn = request.sentToPestecAt ? sfDate(String(request.sentToPestecAt)) : '';
  return {
    requestNumber: requestLabel(request),
    location: request.locationOfSewer ?? '',
    crossStreet: request.crossStreet ?? '',
    zipCode: request.zipCode ?? '',
    latitude: request.latitude ?? null,
    longitude: request.longitude ?? null,
    dateObserved: request.dateActivityObserved ?? '',
    activityObserved: [...(request.pestsObserved ?? []), ...signLabels(request.observedRodentActivity ?? [], request.signLevels)],
    activityLevel: request.activityLevel ?? '',
    sentOn,
    dueBy: sentOn ? addDays(sentOn, RESPONSE_TARGET_DAYS) : '',
    acknowledged: Boolean(request.acknowledgedAt),
    areaInstruction: areaInstruction(request),
  };
}

const SF_TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });

/** What was logged at each pin on the request. Staff notes, photos, technician names and complaints stay out. */
export async function listRequestSpots(request: SewerBaitingRequestsRecordType) {
  const areas = (await Promise.all([request.activityArea ?? []].flat().map(id => zite.activityAreas.findOne({ id })))).filter(area => area && isRatActivity(area));
  // Activity already sent on an earlier request is listed as history.
  const others = [...new Set(areas.flatMap(area => [area?.sewerBaitingRequests ?? []].flat()))].filter(id => id !== request.id);
  const sent = others.length
    ? (await zite.sewerBaitingRequests.findAll({ filters: { id: { in: others } }, fields: ['sentToPestecAt'], limit: 500 })).records
    : [];
  const madeAt = Date.parse(String(request.createdAt ?? '')) || Date.now();
  const earlier = new Set(sent.filter(record => record.sentToPestecAt && Date.parse(String(record.sentToPestecAt)) < madeAt).map(record => record.id));
  const placed = placedSource(request);
  return [...(placed ? [placed] : []), ...areas.flatMap(area => (area ? [{
    date: area.dateObserved ? String(area.dateObserved).slice(0, 10) : '',
    time: area.loggedAt ? SF_TIME.format(new Date(area.loggedAt)) : '',
    activity: [...(area.pestsObserved ?? []).filter(pest => pest !== 'Mosquitoes'), ...signLabels(area.signsObserved ?? [], area.signLevels)].join(', ') || 'Rodent activity',
    severity: area.activityLevel ?? '',
    treat: area.treatmentPoint ?? '',
    exactSpot: area.exactSpot ?? '',
    sentBefore: [area.sewerBaitingRequests ?? []].flat().some(id => earlier.has(id)),
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    address: [area.location, area.crossStreet ? `near ${area.crossStreet}` : '', area.zipCode].filter(Boolean).join(', '),
  }] : []))].sort((a, b) => b.date.localeCompare(a.date));
}

/** The Location ID and the addresses linked to a street spot. Pestec gets no other location details. */
export async function loadRequestLocation(request: SewerBaitingRequestsRecordType) {
  const id = [request.locationRecord ?? []].flat()[0];
  const location = id ? await zite.locations.findOne({ id }) : undefined;
  if (!location) return { locationId: '', nearbyAddresses: [] };
  const linked = await Promise.all([location.nearbyLocations ?? []].flat().map(nearby => zite.locations.findOne({ id: nearby, fields: ['address'] })));
  const addresses = [...linked.map(item => item?.address?.trim() ?? ''), ...(location.otherNearbyAddresses ?? '').split('\n').map(line => line.trim())];
  return { locationId: location.locationId ?? '', nearbyAddresses: [...new Set(addresses.filter(Boolean))] };
}

export async function listBaitProducts() {
  const { records } = await zite.pestecOptions.findAll({
    filters: { list: 'Bait product', active: true },
    sort: [{ field: 'sortOrder', direction: 'asc' }, { field: 'label', direction: 'asc' }],
    limit: 200,
  });
  const labels = records.map(record => record.label?.trim()).filter((label): label is string => Boolean(label) && label !== OTHER_PRODUCT);
  return [...new Set(labels), OTHER_PRODUCT];
}

export async function listVisitsForRequest(requestId: string) {
  const { records } = await zite.pestecTreatmentVisits.findAll({
    filters: { baitingRequest: requestId },
    sort: [{ field: 'dateResponded', direction: 'desc' }],
    limit: 50,
  });
  return records.map(visit => ({
    visitType: visit.visitType ?? '',
    dateResponded: visit.dateResponded ?? '',
    locations: [visit.pestecTreatmentLocations ?? []].flat().length,
  }));
}

const isOurUpload = (url: string) => UPLOAD_HOSTS.some(host => url.startsWith(host));

async function recipientsOf(type: 'Pestec replies' | 'Mosquito alerts') {
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: type }, limit: 50 });
  return [...new Set(records.map(record => record.email?.trim().toLowerCase()).filter((email): email is string => Boolean(email)))];
}

async function requesterEmail(request: SewerBaitingRequestsRecordType) {
  const userId = [request.requestedBy ?? []].flat()[0];
  if (!userId) return undefined;
  try {
    const { records } = await zite.auth.findAllUsers({ appIds: [INTERNAL_APP_ID], filters: { id: userId }, limit: 1 });
    return records[0]?.email?.trim().toLowerCase() || undefined;
  } catch (error) {
    console.error('Could not look up the requesting technician for the Pestec summary Cc.', error);
    return undefined;
  }
}

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const mapLink = (lat: number | null, lng: number | null) =>
  lat !== null && lng !== null ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : '';

/** Pestec Status after this visit. Staff-set Closed is never changed, and a later inspection-only visit doesn't undo Treated. */
export async function updatePestecTreatmentVisit(input: {
  request: SewerBaitingRequestsRecordType;
  visitId: string;
  submission: unknown;
  submissionKey: string;
}) {
  const { request, visitId, submissionKey } = input;
  const parsed = submissionSchema.safeParse(input.submission);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ZiteError('BAD_REQUEST', first ? `${first.path.join('.')}: ${first.message}` : 'Check the form and try again.');
  }
  const submission = parsed.data;
  const { visit, locations } = submission;

  const today = sfToday();
  const sentOn = request.sentToPestecAt ? sfDate(String(request.sentToPestecAt)) : '';
  if (visit.dateResponded > today) throw new ZiteError('BAD_REQUEST', 'The date baited cannot be in the future.');
  if (sentOn && visit.dateResponded < sentOn) throw new ZiteError('BAD_REQUEST', `The date baited cannot be before ${sentOn}, when DPH sent the request.`);

  const allPhotos = [...visit.photos, ...locations.flatMap(row => row.photos)];
  if (allPhotos.some(photo => !isOurUpload(photo.url))) throw new ZiteError('BAD_REQUEST', 'Photos must be uploaded through this form.');

  const existingVisit = await zite.pestecTreatmentVisits.findOne({ id: visitId });
  if (!existingVisit) throw new ZiteError('NOT_FOUND', 'Visit not found.');
  if ([existingVisit.baitingRequest ?? []].flat()[0] !== request.id) throw new ZiteError('FORBIDDEN', 'Visit belongs to another request.');

  const now = new Date().toISOString();
  const number = requestLabel(request);

  await zite.pestecTreatmentVisits.update({
    id: existingVisit.id,
    record: {
      visitLabel: `${number} · ${visit.visitType} · ${visit.dateResponded}`,
      visitType: visit.visitType,
      dateResponded: visit.dateResponded,
      pestecTechnician: visit.pestecTechnician,
      overallNotes: visit.overallNotes || null,
      photos: visit.photos,
      formVersion: FORM_VERSION,
      submissionKey,
      lastEditedAt: now,
    },
  });

  const existingLocations = await zite.pestecTreatmentLocations.findAll({
    filters: { visit: existingVisit.id },
    limit: 200,
  });

  const newRows = new Map(locations.map((loc, idx) => [`${submissionKey}:${idx}`, { loc, idx }]));
  const currentRows = new Map(existingLocations.records.map(loc => [loc.rowKey ?? '', loc]));

  const creates: any[] = [];
  const updates: Array<{ id: string; record: any }> = [];

  for (const [rowKey, { loc, idx }] of newRows.entries()) {
    const existing = currentRows.get(rowKey);
    const mapped = {
      location: loc.location,
      structureType: loc.structureType,
      structureId: loc.structureId || null,
      latitude: loc.latitude,
      longitude: loc.longitude,
      treated: loc.treated,
      baitProduct: loc.treated === 'Baited' ? (loc.baitProduct === OTHER_PRODUCT ? `Other: ${loc.baitProductOther}` : loc.baitProduct) : null,
      baitPlaced: loc.treated === 'Baited' ? loc.baitPlaced : null,
      baitConsumed: loc.treated === 'Baited' ? loc.baitConsumed : null,
      baitUnit: loc.treated === 'Baited' ? loc.baitUnit : null,
      baitEaten: loc.treated === 'Baited' ? loc.baitEaten : null,
      evidenceOfActivity: loc.evidence,
      obstructed: loc.obstructed,
      obstructionTypes: loc.obstructed ? loc.obstructionTypes : [],
      obstructionNotes: loc.obstructed ? loc.obstructionNotes || null : null,
      missingHardware: loc.missingHardware,
      hardwareReplaced: loc.hardwareReplaced,
      standingWater: loc.standingWater,
      mosquitoesSeen: loc.mosquitoesSeen,
      mosquitoLevel: mosquitoFound(loc) ? loc.mosquitoLevel : null,
      photos: loc.photos,
      notes: loc.notes || null,
      sortOrder: idx + 1,
      rowKey,
    };
    if (existing) {
      updates.push({ id: existing.id, record: mapped });
    } else {
      creates.push({ ...mapped, visit: [existingVisit.id], baitingRequest: [request.id] });
    }
  }

  if (creates.length) {
    await zite.pestecTreatmentLocations.bulkCreate({ records: creates, matchOn: ['rowKey'] });
  }
  for (const update of updates) {
    await zite.pestecTreatmentLocations.update(update);
  }

  const deletedKeys = [...currentRows.keys()].filter(k => !newRows.has(k));
  for (const key of deletedKeys) {
    const existing = currentRows.get(key);
    if (existing) await zite.pestecTreatmentLocations.delete({ id: existing.id });
  }

  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: {
      pestecStatus: await loadPestecStatus(request, structuresToTreat(await listRequestSpots(request))),
      lastEditedAt: now,
    },
  });

  const complaintId = [request.complaint ?? []].flat()[0];
  if (complaintId) {
    const baited = locations.filter(row => row.treated === 'Baited').length;
    const noteText = [
      `Pestec updated their ${visit.visitType.toLowerCase()} visit from ${visit.dateResponded} on ${number}.`,
      `${locations.length} location${locations.length === 1 ? '' : 's'} checked, ${baited} baited.`,
      locations.some(mosquitoFound) ? 'Mosquito activity reported.' : '',
      `Technician: ${visit.pestecTechnician}.`,
    ].filter(Boolean).join(' ');
    await zite.complaintNotes.bulkCreate({
      records: [{ noteDate: today, note: noteText, complaint: [complaintId], noteType: 'Pestec', submissionKey: `pestec-edit-${submissionKey}` }],
      matchOn: ['submissionKey'],
    });
  }

  const mosquitoAlert = locations.some(mosquitoFound);

  return { visitId: existingVisit.id, requestNumber: number, mosquitoAlert, duplicate: false };
}

/**
 * The one write path for Pestec treatment data. The link form calls it today; CSV import,
 * staff entry and a webhook should call it too, so every channel follows the same rules.
 */
export async function recordPestecVisit(input: {
  request: SewerBaitingRequestsRecordType;
  submission: unknown;
  submissionKey: string;
  source: 'Link form' | 'CSV import' | 'Staff entry' | 'Webhook';
}) {
  const { request, submissionKey, source } = input;
  const parsed = submissionSchema.safeParse(input.submission);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ZiteError('BAD_REQUEST', first ? `${first.path.join('.')}: ${first.message}` : 'Check the form and try again.');
  }
  const submission = parsed.data;
  const { visit, locations } = submission;

  // Dates: not before the request went to Pestec, not after today in San Francisco.
  const today = sfToday();
  const sentOn = request.sentToPestecAt ? sfDate(String(request.sentToPestecAt)) : '';
  if (visit.dateResponded > today) throw new ZiteError('BAD_REQUEST', 'The date baited cannot be in the future.');
  if (sentOn && visit.dateResponded < sentOn) throw new ZiteError('BAD_REQUEST', `The date baited cannot be before ${sentOn}, when DPH sent the request.`);

  const allPhotos = [...visit.photos, ...locations.flatMap(row => row.photos)];
  if (allPhotos.some(photo => !isOurUpload(photo.url))) throw new ZiteError('BAD_REQUEST', 'Photos must be uploaded through this form.');

  // A retry (same Submission Key) re-runs every step below instead of stopping at the saved visit:
  // if the first try saved the visit but failed later, the location rows, request dates, complaint
  // note and emails still get written. Each step is safe to repeat (upserts on Row Key and
  // Submission Key, and emails are skipped once their sent time is stamped).
  const existing = await zite.pestecTreatmentVisits.findOne({ filters: { submissionKey } });
  if (existing && [existing.baitingRequest ?? []].flat()[0] !== request.id) {
    throw new ZiteError('CONFLICT', 'This form was already submitted.');
  }

  const now = new Date().toISOString();
  const number = requestLabel(request);
  const visitResult = existing ? { records: [existing] } : await zite.pestecTreatmentVisits.bulkCreate({
    records: [{
      visitLabel: `${number} · ${visit.visitType} · ${visit.dateResponded}`,
      baitingRequest: [request.id],
      visitType: visit.visitType,
      dateResponded: visit.dateResponded,
      pestecTechnician: visit.pestecTechnician,
      overallNotes: visit.overallNotes || null,
      photos: visit.photos,
      source,
      reviewStatus: 'New',
      formVersion: FORM_VERSION,
      submissionKey,
      submittedAt: now,
      lastEditedAt: now,
    }],
    matchOn: ['submissionKey'],
  });
  const saved = visitResult.records[0];
  if (!saved) throw new ZiteError('CONFLICT', 'The visit could not be saved. Try again.');

  await zite.pestecTreatmentLocations.bulkCreate({
    records: locations.map((row, index) => ({
      location: row.location,
      visit: [saved.id],
      baitingRequest: [request.id],
      structureType: row.structureType,
      structureId: row.structureId || null,
      latitude: row.latitude,
      longitude: row.longitude,
      treated: row.treated,
      baitProduct: row.treated === 'Baited' ? (row.baitProduct === OTHER_PRODUCT ? `Other: ${row.baitProductOther}` : row.baitProduct) : null,
      baitPlaced: row.treated === 'Baited' ? row.baitPlaced : null,
      baitConsumed: row.treated === 'Baited' ? row.baitConsumed : null,
      baitUnit: row.treated === 'Baited' ? row.baitUnit : null,
      baitEaten: row.treated === 'Baited' ? row.baitEaten : null,
      evidenceOfActivity: row.evidence,
      obstructed: row.obstructed,
      obstructionTypes: row.obstructed ? row.obstructionTypes : [],
      obstructionNotes: row.obstructed ? row.obstructionNotes || null : null,
      missingHardware: row.missingHardware,
      hardwareReplaced: row.hardwareReplaced,
      standingWater: row.standingWater,
      mosquitoesSeen: row.mosquitoesSeen,
      mosquitoLevel: mosquitoFound(row) ? row.mosquitoLevel : null,
      photos: row.photos,
      notes: row.notes || null,
      sortOrder: index + 1,
      rowKey: `${submissionKey}:${index}`,
    })),
    matchOn: ['rowKey'],
  });

  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: {
      pestecStatus: await loadPestecStatus(request, structuresToTreat(await listRequestSpots(request))),
      firstPestecResponseAt: request.firstPestecResponseAt ?? now,
      lastPestecVisitAt: existing ? (request.lastPestecVisitAt ?? now) : now,
      // A report proves Pestec got the email, even if they never tapped Confirm receipt.
      emailFirstOpenedAt: request.emailFirstOpenedAt ?? now,
      acknowledgedAt: request.acknowledgedAt ?? now,
    },
  });

  const complaintId = [request.complaint ?? []].flat()[0];
  if (complaintId) {
    const baited = locations.filter(row => row.treated === 'Baited').length;
    const noteText = [
      `Pestec reported a ${visit.visitType.toLowerCase()} visit on ${visit.dateResponded} for ${number} (${request.locationOfSewer ?? 'location not recorded'}).`,
      `${locations.length} location${locations.length === 1 ? '' : 's'} checked, ${baited} baited.`,
      locations.some(mosquitoFound) ? 'Mosquito activity reported.' : '',
      `Technician: ${visit.pestecTechnician}.`,
    ].filter(Boolean).join(' ');
    await zite.complaintNotes.bulkCreate({
      records: [{ noteDate: today, note: noteText, complaint: [complaintId], noteType: 'Pestec', submissionKey: `pestec-${submissionKey}` }],
      matchOn: ['submissionKey'],
    });
  }

  const mosquitoAlert = locations.some(mosquitoFound);
  // Emails never block the save: the data is in, and DPH staff see it in the app either way.
  await Promise.all([
    saved.summaryEmailedAt ? Promise.resolve() : sendSummaryEmail(request, saved.id, submission).catch(error => console.error('Pestec summary email failed.', error)),
    mosquitoAlert && !saved.mosquitoAlertSentAt ? sendMosquitoAlert(request, saved.id, submission).catch(error => console.error('Mosquito alert email failed.', error)) : Promise.resolve(),
  ]);

  return { visitId: saved.id, requestNumber: number, mosquitoAlert, duplicate: Boolean(existing) };
}

/** Several values go on their own lines. */
const row = (label: string, ...values: string[]) =>
  `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;vertical-align:top;">${values.map(escapeHtml).join('<br>')}</td></tr>`;

function locationRows(submission: Submission) {
  return submission.locations.map((loc, index) => {
    const bait = loc.treated === 'Baited'
      ? [loc.baitProduct === OTHER_PRODUCT ? `Other: ${loc.baitProductOther}` : loc.baitProduct,
        loc.baitPlaced !== null ? `placed ${loc.baitPlaced} ${loc.baitUnit ?? ''}` : '',
        loc.baitConsumed !== null ? `consumed ${loc.baitConsumed} ${loc.baitUnit ?? ''}` : '',
        loc.baitEaten ?? ''].filter(Boolean).join(', ')
      : 'Not baited';
    const details = [
      `Bait: ${bait}`,
      loc.evidence.length ? `Activity: ${loc.evidence.join(', ')}` : '',
      loc.obstructed ? `Obstructed: ${loc.obstructionTypes.join(', ')}${loc.obstructionNotes ? ` (${loc.obstructionNotes})` : ''}` : '',
      loc.missingHardware.length && !loc.missingHardware.includes('None') ? `Missing: ${loc.missingHardware.join(', ')}${loc.hardwareReplaced ? ' (replaced)' : ''}` : '',
      `Standing water: ${loc.standingWater ?? 'Not answered'}`,
      mosquitoFound(loc) ? `Mosquitoes: ${loc.mosquitoesSeen}, ${loc.mosquitoLevel}` : '',
      loc.notes ? `Notes: ${loc.notes}` : '',
    ].filter(Boolean);
    return row(`${index + 1}. ${structureLabel(loc.structureType)}: ${loc.location}${loc.structureId ? ` (${loc.structureId})` : ''}`, ...details);
  }).join('');
}

async function sendSummaryEmail(request: SewerBaitingRequestsRecordType, visitId: string, submission: Submission) {
  const [contacts, techEmail] = await Promise.all([recipientsOf('Pestec replies'), requesterEmail(request)]);
  const to = contacts.length ? contacts : [FALLBACK_DPH_CONTACT];
  const cc = techEmail && !to.includes(techEmail) ? [techEmail] : undefined;
  const number = requestLabel(request);
  const { visit } = submission;
  const photoCount = visit.photos.length + submission.locations.reduce((sum, loc) => sum + loc.photos.length, 0);
  const result = await sendOutgoingEmail({
    to,
    cc,
    subject: `Pestec ${visit.visitType.toLowerCase()} report — ${number}`,
    html: `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(visit.pestecTechnician)} reported ${submission.locations.length} location(s) for ${escapeHtml(number)}.</div>
<h1 style="margin:0 0 8px;font-size:20px;">Pestec treatment report</h1>
<p style="margin:0 0 12px;">Hello,</p>
<p style="margin:0 0 16px;">Pestec has sent a treatment report for ${escapeHtml([number, request.locationOfSewer].filter(Boolean).join(' at '))}. The details are below.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${row('Visit type', visit.visitType)}${row('Date baited', formatFullDay(visit.dateResponded))}${row('Pestec technician', visit.pestecTechnician)}${visit.overallNotes ? row('Notes', visit.overallNotes) : ''}${photoCount ? row('Photos', `${photoCount} attached in the app`) : ''}
${locationRows(submission)}
</table>
${staffButton(request.id)}
<p style="margin:16px 0 0;font-size:14px;">Please open the baiting request in SF Vector Activity and Treatment Tracker to see the full report and review it. The visit is marked Unreviewed until DPH staff check it.</p>
<p style="margin:12px 0 0;font-size:14px;">Thank you.</p>`,
    idempotencyKey: `pestec-summary-${visitId}`,
  });
  if (!result.success) throw new Error(`Summary email not accepted: ${(result.warnings ?? []).join('; ')}`);
  await zite.pestecTreatmentVisits.update({ id: visitId, record: { summaryEmailedAt: new Date().toISOString() } });
}

async function sendMosquitoAlert(request: SewerBaitingRequestsRecordType, visitId: string, submission: Submission) {
  const recipients = await recipientsOf('Mosquito alerts');
  const to = recipients.length ? recipients : [FALLBACK_DPH_CONTACT];
  const number = requestLabel(request);
  const found = submission.locations.filter(mosquitoFound);
  // Only the structure, the finding and a map link: never complaint or complainant details.
  const rows = found.map(loc => {
    const map = mapLink(loc.latitude, loc.longitude) || mapLink(request.latitude ?? null, request.longitude ?? null);
    return `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;"><strong>${escapeHtml(structureLabel(loc.structureType))}: ${escapeHtml(loc.location)}</strong><br>${escapeHtml(loc.mosquitoesSeen)} · level ${escapeHtml(loc.mosquitoLevel)} · standing water ${escapeHtml(loc.standingWater)}${map ? `<br><a href="${escapeHtml(map)}">Open in Google Maps</a>` : ''}</td></tr>`;
  }).join('');
  const attachments = found.flatMap(loc => loc.photos).slice(0, 5).map(photo => ({ filename: photo.filename, url: photo.url }));
  const result = await sendOutgoingEmail({
    to,
    subject: `Mosquito activity reported — ${number}`,
    html: `<div style="display:none;max-height:0;overflow:hidden;">Pestec saw mosquitoes at ${found.length} location(s) on ${escapeHtml(formatFullDay(submission.visit.dateResponded))}.</div>
<h1 style="margin:0 0 8px;font-size:20px;">Mosquito activity reported by Pestec</h1>
<p style="margin:0 0 12px;">Hello,</p>
<p style="margin:0 0 16px;">Pestec reported mosquito activity during a visit on ${escapeHtml(formatFullDay(submission.visit.dateResponded))} for ${escapeHtml(number)}. The visit was reported by ${escapeHtml(submission.visit.pestecTechnician)}. The details are below for your information.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>${staffButton(request.id)}
<p style="margin:16px 0 0;font-size:14px;">Thank you.</p>`,
    attachments: attachments.length ? attachments : undefined,
    idempotencyKey: `pestec-mosquito-${visitId}`,
  });
  if (!result.success) throw new Error(`Mosquito alert not accepted: ${(result.warnings ?? []).join('; ')}`);
  await zite.pestecTreatmentVisits.update({ id: visitId, record: { mosquitoAlertSentAt: new Date().toISOString() } });
}

/**
 * Records that Pestec opened a link (first time only) and, from the Confirm receipt button,
 * that they acknowledged the request. Called from the page after it loads, never from a
 * loader, so link previews and hover prefetches don't count as opens.
 */
export async function recordLinkOpened(request: SewerBaitingRequestsRecordType, acknowledge: boolean) {
  const now = new Date().toISOString();
  const record: { emailFirstOpenedAt?: string; acknowledgedAt?: string } = {};
  if (!request.emailFirstOpenedAt) record.emailFirstOpenedAt = now;
  if (acknowledge && !request.acknowledgedAt) record.acknowledgedAt = now;
  if (Object.keys(record).length) await zite.sewerBaitingRequests.update({ id: request.id, record });
  return { acknowledged: Boolean(request.acknowledgedAt || record.acknowledgedAt) };
}
