import { ZiteError } from 'zitejs/start';
import { zite, type PestecTreatmentVisitsRecordType, type SewerBaitingRequestsRecordType } from 'zitejs/db';
import { isRatActivity } from './rat-activity';
import { sendOutgoingEmail } from './outgoing-email.server';
import { verifyPestecSignature } from './pestec-link.server';
import { loadPestecStatus } from './pestec-status.server';
import { signLabels } from './sign-levels';
import { formatFullDay } from './dates';
import { mapLines, spotInWords } from './email-map';

import { addDays, areaInstruction, dropHiddenAnswers, earliestVisitDay, FORM_VERSION, type LinkParams, mosquitoFound, OTHER_PRODUCT, placedSource, RESPONSE_TARGET_DAYS, sfDate, sfToday, structureLabel, structuresToTreat, type Submission, submissionSchema } from './pestec-form';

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
    visitsFrom: earliestVisitDay(request),
    /** Pestec sees that DPH closed the request, not the reason. */
    closed: request.pestecStatus === 'Closed',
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

/** Checks a submission against the form's rules and the request's dates. */
function checkSubmission(request: SewerBaitingRequestsRecordType, input: unknown): Submission {
  const parsed = submissionSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ZiteError('BAD_REQUEST', first ? `${first.path.join('.')}: ${first.message}` : 'Check the form and try again.');
  }
  const { visit, locations } = parsed.data;
  // Dates: not before DPH made the request, not after today in San Francisco.
  const earliest = earliestVisitDay(request);
  if (visit.dateResponded > sfToday()) throw new ZiteError('BAD_REQUEST', 'The date baited cannot be in the future.');
  if (earliest && visit.dateResponded < earliest) throw new ZiteError('BAD_REQUEST', `The date baited cannot be before ${earliest}, when DPH made the request.`);
  const allPhotos = [...visit.photos, ...locations.flatMap(place => place.photos)];
  if (allPhotos.some(photo => !isOurUpload(photo.url))) throw new ZiteError('BAD_REQUEST', 'Photos must be uploaded through this form.');
  return { visit, locations: locations.map(dropHiddenAnswers) };
}

const visitFields = (visit: Submission['visit']) => ({
  visitType: visit.visitType,
  dateResponded: visit.dateResponded,
  pestecTechnician: visit.pestecTechnician,
  overallNotes: visit.overallNotes || null,
  photos: visit.photos,
});

const locationFields = (place: Submission['locations'][number]) => ({
  location: place.location,
  structureType: place.structureType,
  structureId: place.structureId || null,
  latitude: place.latitude,
  longitude: place.longitude,
  treated: place.treated,
  baitProduct: place.baitProduct === OTHER_PRODUCT ? `Other: ${place.baitProductOther}` : place.baitProduct || null,
  baitPlaced: place.baitPlaced,
  baitConsumed: place.baitConsumed,
  baitUnit: place.baitUnit,
  baitEaten: place.baitEaten,
  evidenceOfActivity: place.evidence,
  obstructed: place.obstructed,
  obstructionTypes: place.obstructionTypes,
  obstructionNotes: place.obstructionNotes || null,
  missingHardware: place.missingHardware,
  hardwareReplaced: place.hardwareReplaced,
  standingWater: place.standingWater,
  mosquitoesSeen: place.mosquitoesSeen,
  mosquitoLevel: place.mosquitoLevel,
  photos: place.photos,
  notes: place.notes || null,
});

/** One value as text, so a blank, null and missing answer are the same, and lists compare in any order. */
const asText = (value: unknown): string => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(item => (item && typeof item === 'object' && 'url' in item ? String(item.url) : String(item))).sort().join('|');
  return String(value);
};
function sameAnswers(saved: object, fresh: object) {
  const before = saved as Record<string, unknown>;
  return Object.entries(fresh).every(([key, value]) => {
    if (typeof value === 'number') return before[key] !== null && before[key] !== undefined && Number(before[key]) === value;
    return key === 'dateResponded' ? asText(before[key]).slice(0, 10) === value : asText(before[key]) === asText(value);
  });
}

const timeOf = (value: unknown) => (value ? new Date(String(value)).getTime() || 0 : 0);

type Finding = { structureType?: string | null; location?: string | null; mosquitoesSeen?: string | null; mosquitoLevel?: string | null };
/** True when a place has mosquitoes that weren't in the saved report. Repeats count. */
function hasNewMosquitoes(before: readonly Finding[], now: readonly Finding[]) {
  const key = (row: Finding) => [row.structureType, row.location, row.mosquitoesSeen, row.mosquitoLevel].join('|');
  const left = before.filter(mosquitoFound).map(key);
  return now.filter(mosquitoFound).some(row => {
    const at = left.indexOf(key(row));
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

/** Saves a correction Pestec made to a visit they already sent. */
export async function updatePestecTreatmentVisit(input: { request: SewerBaitingRequestsRecordType; visitId: string; submission: unknown; basedOn?: string }) {
  const submission = checkSubmission(input.request, input.submission);
  const existing = await zite.pestecTreatmentVisits.findOne({ id: input.visitId });
  if (!existing) throw new ZiteError('NOT_FOUND', 'Visit not found.');
  if ([existing.baitingRequest ?? []].flat()[0] !== input.request.id) throw new ZiteError('FORBIDDEN', 'Visit belongs to another request.');
  // Keep the visit's own key: its location rows are filed under it.
  return saveVisit({ request: input.request, submission, existing, submissionKey: existing.submissionKey || existing.id, correction: true, basedOn: input.basedOn });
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
  const submission = checkSubmission(request, input.submission);
  const existing = await zite.pestecTreatmentVisits.findOne({ filters: { submissionKey } });
  if (existing && [existing.baitingRequest ?? []].flat()[0] !== request.id) {
    throw new ZiteError('CONFLICT', 'This form was already submitted.');
  }
  return saveVisit({ request, submission, existing, submissionKey, source, correction: false });
}

/**
 * A retry (same Submission Key) re-runs every step below instead of stopping at the saved visit:
 * if the first try saved the visit but failed later, the location rows, request dates, complaint
 * note and emails still get written. Each step is safe to repeat: upserts on Row Key and Submission
 * Key, and an email is skipped once its sent time is stamped. A correction clears those stamps first,
 * so staff hear about it even after a failed try.
 *
 * It never replaces a saved visit by surprise. A new report whose key is already saved with other answers
 * may be the next visit typed into an old form, and a correction may start from an old copy. Both come
 * back as a conflict with nothing saved, and the page asks Pestec what to do.
 */
async function saveVisit({ request, submission, existing, submissionKey, source, correction, basedOn }: {
  request: SewerBaitingRequestsRecordType;
  submission: Submission;
  existing: PestecTreatmentVisitsRecordType | undefined;
  submissionKey: string;
  source?: string;
  correction: boolean;
  basedOn?: string;
}) {
  const { visit, locations } = submission;
  const now = new Date().toISOString();
  const number = requestLabel(request);
  const fields = { visitLabel: `${number} · ${visit.visitType} · ${visit.dateResponded}`, ...visitFields(visit), formVersion: FORM_VERSION, submissionKey };
  const rows = locations.map((place, index) => ({ ...locationFields(place), sortOrder: index + 1, rowKey: `${submissionKey}:${index}` }));

  const savedRows = existing ? (await zite.pestecTreatmentLocations.findAll({ filters: { visit: existing.id }, limit: 200 })).records : [];
  const savedByKey = new Map(savedRows.map(saved => [saved.rowKey ?? '', saved]));
  const missing = rows.filter(fresh => !savedByKey.has(fresh.rowKey)).length;
  const sameSoFar = Boolean(existing) && sameAnswers(existing!, visitFields(visit)) && savedRows.length + missing === rows.length
    && rows.every((fresh, index) => { const saved = savedByKey.get(fresh.rowKey); return !saved || sameAnswers(saved, locationFields(locations[index]!)); });
  const changed = Boolean(existing) && !(sameSoFar && missing === 0);
  const corrected = Boolean(existing) && timeOf(existing?.lastEditedAt) !== timeOf(existing?.submittedAt);
  // Anything after the first version goes out as an update, also when a plain retry sends it.
  const update = correction || corrected;
  if (existing && changed) {
    // A first try that stopped before every place was saved isn't a conflict: this one finishes it.
    const unfinished = sameSoFar && !existing.summaryEmailedAt && !corrected;
    const editedSince = basedOn !== undefined && timeOf(basedOn) !== timeOf(existing.lastEditedAt);
    if (correction ? editedSince : !unfinished) return { conflict: true as const, visitId: existing.id, visitDate: String(existing.dateResponded ?? '').slice(0, 10) };
  }
  const newMosquitoes = hasNewMosquitoes(savedRows, rows);
  let summaryDue = !existing?.summaryEmailedAt;
  let alertDue = !existing?.mosquitoAlertSentAt;

  let visitId = existing?.id;
  if (existing) {
    const record: Parameters<typeof zite.pestecTreatmentVisits.update>[0]['record'] = { ...fields };
    if (correction && changed) {
      record.summaryEmailedAt = null;
      summaryDue = true;
      // Staff checked the earlier version. "Needs follow-up" stays: it is still on their list.
      if (existing.reviewStatus === 'Reviewed') Object.assign(record, { reviewStatus: 'New', reviewedBy: null, reviewedAt: null });
    }
    if (correction && newMosquitoes) { record.mosquitoAlertSentAt = null; alertDue = true; }
    await zite.pestecTreatmentVisits.update({ id: existing.id, record });
  } else {
    const { records } = await zite.pestecTreatmentVisits.bulkCreate({
      records: [{ ...fields, baitingRequest: [request.id], source: source as 'Link form', reviewStatus: 'New', submittedAt: now, lastEditedAt: now }],
      matchOn: ['submissionKey'],
    });
    visitId = records[0]?.id;
  }
  if (!visitId) throw new ZiteError('CONFLICT', 'The visit could not be saved. Try again.');

  await zite.pestecTreatmentLocations.bulkCreate({ records: rows.map(fresh => ({ ...fresh, visit: [visitId], baitingRequest: [request.id] })), matchOn: ['rowKey'] });
  const kept = new Set(rows.map(fresh => fresh.rowKey));
  for (const saved of savedRows) if (!kept.has(saved.rowKey ?? '')) await zite.pestecTreatmentLocations.delete({ id: saved.id });
  // Last, so a correction that stopped halfway can be sent again without looking like someone else's change.
  if (correction && summaryDue) await zite.pestecTreatmentVisits.update({ id: visitId, record: { lastEditedAt: now } });

  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: {
      pestecStatus: await loadPestecStatus(request, structuresToTreat(await listRequestSpots(request))),
      ...(correction ? { lastEditedAt: now } : {
        firstPestecResponseAt: request.firstPestecResponseAt ?? now,
        // A retry can come after a newer visit, so the date only moves forward.
        lastPestecVisitAt: existing ? new Date(Math.max(timeOf(request.lastPestecVisitAt), timeOf(existing.submittedAt)) || Date.now()).toISOString() : now,
        // A report proves Pestec got the email, even if they never tapped Confirm receipt.
        emailFirstOpenedAt: request.emailFirstOpenedAt ?? now,
        acknowledgedAt: request.acknowledgedAt ?? now,
      }),
    },
  });

  const complaintId = [request.complaint ?? []].flat()[0];
  if (complaintId) {
    const baited = locations.filter(place => place.treated === 'Baited').length;
    const noteText = [
      correction
        ? `Pestec updated their ${visit.visitType.toLowerCase()} visit from ${visit.dateResponded} on ${number}.`
        : `Pestec reported a ${visit.visitType.toLowerCase()} visit on ${visit.dateResponded} for ${number} (${request.locationOfSewer ?? 'location not recorded'}).`,
      `${locations.length} location${locations.length === 1 ? '' : 's'} checked, ${baited} baited.`,
      locations.some(mosquitoFound) ? 'Mosquito activity reported.' : '',
      `Technician: ${visit.pestecTechnician}.`,
    ].filter(Boolean).join(' ');
    await zite.complaintNotes.bulkCreate({
      records: [{ noteDate: sfToday(), note: noteText, complaint: [complaintId], noteType: 'Pestec', submissionKey: correction ? `pestec-edit-${visitId}` : `pestec-${submissionKey}` }],
      matchOn: ['submissionKey'],
    });
  }

  const found = locations.some(mosquitoFound);
  // Emails never block the save: the data is in, and DPH staff see it in the app either way.
  const [, alerted] = await Promise.all([
    summaryDue ? sendSummaryEmail(request, visitId, submission, update).catch(error => console.error('Pestec summary email failed.', error)) : undefined,
    found && alertDue ? sendMosquitoAlert(request, visitId, submission, update).then(() => true, error => { console.error('Mosquito alert email failed.', error); return false; }) : found,
  ]);

  return { visitId, requestNumber: number, mosquitoAlert: alerted, duplicate: Boolean(existing) };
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
    return row(`${index + 1}. ${structureLabel(loc.structureType)}: ${spotInWords(loc.location)}${loc.structureId ? ` (${loc.structureId})` : ''}`, ...details);
  }).join('');
}

/** Each update needs its own key, or the mail service drops it as a repeat of the first email. */
const emailKey = (name: string, visitId: string, update: boolean) => `${name}-${visitId}${update ? `-${Date.now()}` : ''}`;

async function sendSummaryEmail(request: SewerBaitingRequestsRecordType, visitId: string, submission: Submission, update: boolean) {
  const [contacts, techEmail] = await Promise.all([recipientsOf('Pestec replies'), requesterEmail(request)]);
  const to = contacts.length ? contacts : [FALLBACK_DPH_CONTACT];
  const cc = techEmail && !to.includes(techEmail) ? [techEmail] : undefined;
  const number = requestLabel(request);
  const { visit } = submission;
  const photoCount = visit.photos.length + submission.locations.reduce((sum, loc) => sum + loc.photos.length, 0);
  const result = await sendOutgoingEmail({
    to,
    cc,
    subject: `${update ? 'Updated ' : ''}Pestec ${visit.visitType.toLowerCase()} report: ${number}`,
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
    idempotencyKey: emailKey('pestec-summary', visitId, update),
  });
  if (!result.success) throw new Error(`Summary email not accepted: ${(result.warnings ?? []).join('; ')}`);
  await zite.pestecTreatmentVisits.update({ id: visitId, record: { summaryEmailedAt: new Date().toISOString() } });
}

async function sendMosquitoAlert(request: SewerBaitingRequestsRecordType, visitId: string, submission: Submission, update: boolean) {
  const recipients = await recipientsOf('Mosquito alerts');
  const to = recipients.length ? recipients : [FALLBACK_DPH_CONTACT];
  const number = requestLabel(request);
  const found = submission.locations.filter(mosquitoFound);
  // Only the structure, the finding and a map link: never complaint or complainant details.
  const rows = found.map(loc => {
    const map = mapLines(loc.latitude, loc.longitude, loc.location) || mapLines(request.latitude, request.longitude, request.locationOfSewer);
    return `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;"><strong>${escapeHtml(structureLabel(loc.structureType))}: ${escapeHtml(spotInWords(loc.location))}</strong><br>${escapeHtml(loc.mosquitoesSeen)} · level ${escapeHtml(loc.mosquitoLevel)} · standing water ${escapeHtml(loc.standingWater)}${map && `<br>${map}`}</td></tr>`;
  }).join('');
  const attachments = found.flatMap(loc => loc.photos).slice(0, 5).map(photo => ({ filename: photo.filename, url: photo.url }));
  const result = await sendOutgoingEmail({
    to,
    subject: `Mosquito activity reported by Pestec: ${number}`,
    html: `<div style="display:none;max-height:0;overflow:hidden;">Pestec saw mosquitoes at ${found.length} location(s) on ${escapeHtml(formatFullDay(submission.visit.dateResponded))}.</div>
<h1 style="margin:0 0 8px;font-size:20px;">Mosquito activity reported by Pestec</h1>
<p style="margin:0 0 12px;">Hello,</p>
<p style="margin:0 0 16px;">${escapeHtml(submission.visit.pestecTechnician)} from Pestec reported mosquito activity during a visit on ${escapeHtml(formatFullDay(submission.visit.dateResponded))} for ${escapeHtml(number)}. The details are below for your information.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>${staffButton(request.id)}
<p style="margin:16px 0 0;font-size:14px;">Thank you.</p>`,
    attachments: attachments.length ? attachments : undefined,
    idempotencyKey: emailKey('pestec-mosquito', visitId, update),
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
