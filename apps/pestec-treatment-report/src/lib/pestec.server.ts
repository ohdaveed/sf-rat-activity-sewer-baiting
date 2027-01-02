import { ZiteError } from 'zitejs/start';
import { APP_ID } from '../../../rat-complaint-reports/src/lib/app-id';
import { archiveTablesOn, zite, type PestecTreatmentVisitsRecordType, type SewerBaitingRequestsRecordType } from '../../../rat-complaint-reports/src/lib/db.server';
import { loadProductCatalog } from '../../../rat-complaint-reports/src/lib/pesticide-catalog.server';
import { ouncesFor } from '../../../rat-complaint-reports/src/lib/bait-ounces';
import { contractorProductLink, pieces } from '../../../rat-complaint-reports/src/lib/pesticide-catalog';
import { contractorSiteCandidate } from '../../../rat-complaint-reports/src/lib/treatment-site';
import { resolveTreatmentSite } from '../../../rat-complaint-reports/src/lib/treatment-site.server';
import { technicianEmails, uniqueEmails } from '../../../rat-complaint-reports/src/lib/staff-recipients.server';
import { loadPestecResponses } from '../../../rat-complaint-reports/src/lib/pestec-staff.server';
import { countsAsSent } from '../../../rat-complaint-reports/src/lib/test-sends.server';
import { wasSentBefore } from '../../../rat-complaint-reports/src/lib/pestec-timing';
import { isRatActivity } from './rat-activity';
import { sendOutgoingEmail } from '../../../rat-complaint-reports/src/lib/outgoing-email.server';
import { verifyPestecSignature } from '../../../rat-complaint-reports/src/lib/pestec-link.server';
import { loadPestecStatus } from '../../../rat-complaint-reports/src/lib/pestec-status.server';
import { signLabels } from './sign-levels';
import { formatFullDay } from './dates';
import { emailMapImage } from '../../../rat-complaint-reports/src/lib/email-map-image.server';
import { panelPin, pestecMosquitoEmail, treatmentReportEmail, pestecMosquitoSubject, receiptEmail, receiptSubject, treatmentReportSubject } from './pestec-emails';

import { addDays, areaInstruction, dropHiddenAnswers, earliestVisitDay, FORM_VERSION, type LinkParams, mosquitoFound, OTHER_PRODUCT, placedSource, RESPONSE_TARGET_DAYS, sfDate, sfToday, structureLabel, structuresToTreat, type Submission, submissionSchema } from './pestec-form';

// Everything Pestec can reach goes through this file. Public functions never read complainant
// fields, complaint details, notes or source documents: only the fields in toPublicRequest.

/** Used only when Settings has no "Pestec replies" address. */
const APP_NAME = 'Pestec Treatment Report';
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
  // The link in a test email stops working once emails go to Pestec for real.
  if (request.demoSentAt && !(await countsAsSent(request))) return { ok: false, reason: 'expired' };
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
    /** Set on a second request, for places Pestec didn't bait the first time. */
    whatsDifferent: request.whatSDifferent ?? '',
  };
}

const SF_TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });

/** The rat activity on the request, and whether each one already went to Pestec on an earlier request. */
async function loadRequestPins(request: SewerBaitingRequestsRecordType) {
  const areas = (await Promise.all([request.activityArea ?? []].flat().map(id => zite.activityAreas.findOne({ id })))).flatMap(area => (area && isRatActivity(area) ? [area] : []));
  // A second request links only the pins to treat again, so on that one nothing is history.
  if (request.previousRequestId) return areas.map(area => ({ area, sentBefore: false }));
  const others = [...new Set(areas.flatMap(area => [area.sewerBaitingRequests ?? []].flat()))].filter(id => id !== request.id);
  const sent = others.length
    ? (await zite.sewerBaitingRequests.findAll({ filters: { id: { in: others } }, fields: ['sentToPestecAt', 'pestecLinkExpiresAt'], limit: 500 })).records
    : [];
  const earlier = new Set(sent.filter(record => wasSentBefore([record], request.createdAt)).map(record => record.id));
  return areas.map(area => ({ area, sentBefore: [area.sewerBaitingRequests ?? []].flat().some(id => earlier.has(id)) }));
}

/** What was logged at each pin on the request. Staff notes, photos, technician names and complaints stay out. */
export async function listRequestSpots(request: SewerBaitingRequestsRecordType) {
  const pins = await loadRequestPins(request);
  const placed = placedSource(request);
  return [...(placed ? [placed] : []), ...pins.map(({ area, sentBefore }) => ({
    date: area.dateObserved ? String(area.dateObserved).slice(0, 10) : '',
    time: area.loggedAt ? SF_TIME.format(new Date(area.loggedAt)) : '',
    activity: [...(area.pestsObserved ?? []).filter(pest => pest !== 'Mosquitoes'), ...signLabels(area.signsObserved ?? [], area.signLevels)].join(', ') || 'Rodent activity',
    severity: area.activityLevel ?? '',
    treat: area.treatmentPoint ?? '',
    exactSpot: area.exactSpot ?? '',
    sentBefore,
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    address: [area.location, area.crossStreet ? `near ${area.crossStreet}` : '', area.zipCode].filter(Boolean).join(', '),
  }))].sort((a, b) => b.date.localeCompare(a.date));
}

/** The Location ID and the addresses linked to a street spot. Pestec gets no other location details. */
export async function loadRequestLocation(request: SewerBaitingRequestsRecordType) {
  const id = [request.locationRecord ?? []].flat()[0];
  const location = id ? await zite.locations.findOne({ id }) : undefined;
  if (!location) return { locationId: '', nearbyAddresses: [] };
  const linked = await Promise.all([location.nearbyLocations ?? []].flat().map(nearby => zite.locations.findOne({ id: nearby, fields: ['address', 'archived', 'mergedIntoId'] })));
  const addresses = [...linked.filter(item => item && !item.archived && !item.mergedIntoId).map(item => item?.address?.trim() ?? ''), ...(location.otherNearbyAddresses ?? '').split('\n').map(line => line.trim())];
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

/** The visits Pestec already sent, with what the form needs to show and correct them. DPH's review status and other staff fields stay out. */
export async function loadSentVisits(requestId: string) {
  return (await loadPestecResponses([requestId])).map(({ id, visitType, dateResponded, pestecTechnician, overallNotes, photos, submittedAt, lastEditedAt, submissionKey, locations }) =>
    ({ id, visitType, dateResponded, pestecTechnician, overallNotes, photos, submittedAt, lastEditedAt, submissionKey, locations }));
}

const isOurUpload = (url: string) => UPLOAD_HOSTS.some(host => url.startsWith(host));

async function recipientsOf(type: 'Pestec replies' | 'Mosquito alerts') {
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: type }, limit: 50 });
  return [...new Set(records.map(record => record.email?.trim().toLowerCase()).filter((email): email is string => Boolean(email)))];
}

/** The supervisor who sent the request, the technicians whose activity is new on it, and the Technician emails list. A failed lookup never stops the report. */
export async function reportCopies(request: SewerBaitingRequestsRecordType): Promise<string[]> {
  const failed = (error: unknown) => { console.error('Could not look up who to copy on the Pestec report.', error); return []; };
  const listed = technicianEmails();
  const pins: Awaited<ReturnType<typeof loadRequestPins>> = await loadRequestPins(request).catch(failed);
  const technicians = pins.filter(pin => !pin.sentBefore).flatMap(({ area }) => [area.addedBy ?? []].flat());
  return uniqueEmails([...await staffEmails([...senderOf(request), ...technicians]), ...await listed]);
}

const senderOf = (request: SewerBaitingRequestsRecordType) => [request.requestedBy ?? []].flat().slice(0, 1);

/** The addresses of these staff. Anyone who can't be looked up is left out. */
async function staffEmails(ids: readonly string[]): Promise<string[]> {
  const emails = await Promise.all([...new Set(ids)].map(id => zite.auth.findAllUsers({ appIds: [APP_ID], filters: { id }, limit: 1 })
    .then(({ records }) => records.map(user => user.email)).catch(error => { console.error('Could not look up a staff address.', error); return []; })));
  return uniqueEmails(emails.flat());
}

/** The supervisor who sent the request, then the Technician emails list. */
const senderAndTechnicians = async (request: SewerBaitingRequestsRecordType) =>
  uniqueEmails((await Promise.all([staffEmails(senderOf(request)), technicianEmails()])).flat());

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
  return { visit, locations: locations.map(place => dropHiddenAnswers(place, visit.visitType)) };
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
  // The Archive tables don't have this field.
  ...(archiveTablesOn() ? {} : { pucId: place.pucId || null }),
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
  // Pestec's form has no ounces. A visit saved from an invoice keeps the invoice's weight for each piece when Pestec corrects it.
  const inPieces = (unit: unknown) => pieces(asText(unit)) === 'Blocks';
  const hasWeights = savedRows.some(saved => typeof saved.undilutedQtyOz === 'number');
  const weighed = savedRows.filter(saved => inPieces(saved.baitUnit) && saved.baitPlaced && saved.undilutedQtyOz);
  // Only for the same product: the invoice says nothing about what another one weighs.
  const invoiceBait = (product: string | null) => {
    const same = weighed.filter(saved => asText(saved.baitProduct) === asText(product));
    return { each: same.reduce((sum, saved) => sum + Number(saved.baitPlaced), 0), ounces: same.reduce((sum, saved) => sum + Number(saved.undilutedQtyOz), 0) };
  };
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

  const catalog = await loadProductCatalog();
  const linkedRows: Parameters<typeof zite.pestecTreatmentLocations.bulkCreate>[0]['records'] = [];
  for (const fresh of rows) {
      const saved = savedByKey.get(fresh.rowKey);
      const productId = fresh.treated === 'Baited' ? contractorProductLink(catalog, fresh.baitProduct, fresh.baitUnit) : undefined;
      const changedIdentity = saved && (asText(saved.baitProduct) !== asText(fresh.baitProduct) || asText(saved.baitUnit) !== asText(fresh.baitUnit) || asText(saved.treated) !== asText(fresh.treated));
      const hasLink = [saved?.baitProductRecord ?? []].flat().length > 0;
      // Keep a reviewed association on unchanged retries. Do not create staff PUR records or invent a registration number.
      const productLink = !archiveTablesOn() && (changedIdentity || !hasLink)
        ? (productId ? { baitProductRecord: [productId] } : (changedIdentity && hasLink ? { baitProductRecord: [] } : {}))
        : {};
      const changedSite = saved && (asText(saved.structureType) !== asText(fresh.structureType) || asText(saved.structureId) !== asText(fresh.structureId) || asText(saved.location) !== asText(fresh.location) || asText(saved.latitude) !== asText(fresh.latitude) || asText(saved.longitude) !== asText(fresh.longitude));
      const hadSite = [saved?.treatmentSite ?? []].flat().length > 0;
      const siteId = !hadSite || changedSite ? await resolveTreatmentSite(contractorSiteCandidate(fresh)) : undefined;
      const siteLink = !archiveTablesOn() && (siteId || (changedSite && hadSite)) ? { treatmentSite: siteId ? [siteId] : [] } : {};
      const weight = hasWeights ? { undilutedQtyOz: inPieces(fresh.baitUnit) ? ouncesFor(fresh.baitPlaced, invoiceBait(fresh.baitProduct)) : null } : {};
      linkedRows.push({ ...fresh, ...weight, ...productLink, ...siteLink, visit: [visitId], baitingRequest: [request.id] });
  }
  await zite.pestecTreatmentLocations.bulkCreate({ records: linkedRows, matchOn: ['rowKey'] });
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

  const complaintIds = [...new Set([request.complaint ?? []].flat())];
  if (complaintIds.length) {
    const linked = await Promise.all(complaintIds.map(id => zite.complaints.findOne({ id, fields: ['archived'] })));
    const baited = locations.filter(place => place.treated === 'Baited').length;
    const noteText = [
      correction
        ? `Pestec updated their ${visit.visitType.toLowerCase()} visit from ${visit.dateResponded} on ${number}.`
        : `Pestec reported a ${visit.visitType.toLowerCase()} visit on ${visit.dateResponded} for ${number} (${request.locationOfSewer ?? 'location not recorded'}).`,
      `${locations.length} location${locations.length === 1 ? '' : 's'} checked, ${baited} baited.`,
      locations.some(mosquitoFound) ? 'Mosquito activity reported.' : '',
      `Technician: ${visit.pestecTechnician}.`,
    ].filter(Boolean).join(' ');
    const noteKey = correction ? `pestec-edit-${visitId}` : `pestec-${submissionKey}`;
    // The first complaint keeps the plain key, the only one there was when just one got a note.
    const records = complaintIds.flatMap((id, index) => (!linked[index] || linked[index].archived ? []
      : [{ noteDate: sfToday(), note: noteText, complaint: [id], noteType: 'Pestec' as const, submissionKey: index ? `${noteKey}-${id}` : noteKey }]));
    if (records.length) await zite.complaintNotes.bulkCreate({ records, matchOn: ['submissionKey'] });
  }

  const found = locations.some(mosquitoFound);
  // Emails never block the save: the data is in, and DPH staff see it in the app either way.
  const [, alerted] = await Promise.all([
    summaryDue ? sendSummaryEmail(request, visitId, submission, update).catch(error => console.error('Pestec summary email failed.', error)) : undefined,
    found && alertDue ? sendMosquitoAlert(request, visitId, submission, update).then(() => true, error => { console.error('Mosquito alert email failed.', error); return false; }) : found,
  ]);

  return { visitId, requestNumber: number, mosquitoAlert: alerted, duplicate: Boolean(existing) };
}

/** Each update needs its own key, or the mail service drops it as a repeat of the first email. */
const emailKey = (name: string, visitId: string, update: boolean) => `${name}-${visitId}${update ? `-${Date.now()}` : ''}`;

async function sendSummaryEmail(request: SewerBaitingRequestsRecordType, visitId: string, submission: Submission, update: boolean) {
  const [contacts, copies] = await Promise.all([recipientsOf('Pestec replies'), reportCopies(request)]);
  const to = contacts.length ? contacts : [FALLBACK_DPH_CONTACT];
  const others = copies.filter(email => !to.includes(email));
  const number = requestLabel(request);
  const pin = panelPin(request, submission.locations);
  const mapImage = await emailMapImage(pin.latitude, pin.longitude);
  const result = await sendOutgoingEmail({
    appName: APP_NAME,
    to,
    cc: others.length ? others : undefined,
    subject: treatmentReportSubject(request, number, submission, update),
    html: treatmentReportEmail(request, number, submission, mapImage, update),
    idempotencyKey: emailKey('pestec-summary', visitId, update),
  });
  if (!result.success) throw new Error(`Summary email not accepted: ${(result.warnings ?? []).join('; ')}`);
  await zite.pestecTreatmentVisits.update({ id: visitId, record: { summaryEmailedAt: new Date().toISOString() } });
}

async function sendMosquitoAlert(request: SewerBaitingRequestsRecordType, visitId: string, submission: Submission, update: boolean) {
  const [listed, staff] = await Promise.all([recipientsOf('Mosquito alerts'), senderAndTechnicians(request)]);
  const recipients = uniqueEmails([...listed, ...staff]);
  const to = recipients.length ? recipients : [FALLBACK_DPH_CONTACT];
  const number = requestLabel(request);
  const found = submission.locations.filter(mosquitoFound);
  const attachments = found.flatMap(loc => loc.photos).slice(0, 5).map(photo => ({ filename: photo.filename, url: photo.url }));
  const pin = panelPin(request, found);
  const mapImage = await emailMapImage(pin.latitude, pin.longitude);
  const result = await sendOutgoingEmail({
    appName: APP_NAME,
    to,
    subject: pestecMosquitoSubject(request, number),
    html: pestecMosquitoEmail(request, number, submission, mapImage),
    attachments: attachments.length ? attachments : undefined,
    idempotencyKey: emailKey('pestec-mosquito', visitId, update),
  });
  if (!result.success) throw new Error(`Mosquito alert not accepted: ${(result.warnings ?? []).join('; ')}`);
  await zite.pestecTreatmentVisits.update({ id: visitId, record: { mosquitoAlertSentAt: new Date().toISOString() } });
}

/** Tells staff Pestec tapped Confirm receipt. A request sent only as a test tells only its sender. */
async function sendReceiptEmail(request: SewerBaitingRequestsRecordType) {
  const sentAt = request.sentToPestecAt;
  const to = sentAt ? await senderAndTechnicians(request) : await staffEmails(senderOf(request));
  if (!to.length) return;
  const number = requestLabel(request);
  const due = sentAt ? formatFullDay(addDays(sfDate(sentAt), RESPONSE_TARGET_DAYS)) : '';
  const result = await sendOutgoingEmail({
    appName: APP_NAME,
    to,
    subject: `${sentAt ? '' : '[Test] '}${receiptSubject(request, number)}`,
    html: receiptEmail(request, number, due),
    idempotencyKey: `pestec-receipt-${request.id}`,
  });
  if (!result.success) throw new Error(`Receipt email not accepted: ${(result.warnings ?? []).join('; ')}`);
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
  // Pestec's receipt is saved by now, so a failed email is logged and never shown to them.
  if (record.acknowledgedAt) await sendReceiptEmail(request).catch(error => console.error('Receipt email failed.', error));
  return { acknowledged: Boolean(request.acknowledgedAt || record.acknowledgedAt) };
}
