import { ZiteError } from 'zitejs/start';
import { archiveTablesOn, recordSerial, zite, type LocationsRecordType, type SewerBaitingRequestsRecordType } from './db.server';
import { mergeSpots, requestFindings, waitsForReview, type ReviewSpot } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import { sfToday } from './complaint-status.server';
import { waitsToSend } from './baiting-logic';
import { batchProblem, isRequestOpen, type LocationSummary } from './locations';
import { resolveLocation, toLocationSummary } from './locations.server';
import { sfDayOf } from './pestec-timing';
import { ensureRequestNumber, sendRequestToPestec } from './reports.server';
import { addSupport, deleteRequestWithSupport } from './request-support.server';
import type { SignLevel } from './sign-levels';
import { mainPoint, supportProblem, type SourceType } from './source-request';
import { isOtherPestsOnly } from './pest-details';
import { activitySiteCandidate } from './treatment-site';
import { resolveTreatmentSite } from './treatment-site.server';

// Supervisor review: locations with activity that hasn't gone to Pestec, chosen together as one batch.

export type RequestRef = { id: string; requestNumber: string; sentAt: string };
export type ReviewLocation = {
  location: LocationSummary;
  newSpots: ReviewSpot[];
  /** Activity Pestec already has. It goes along as history. */
  sentSpots: ReviewSpot[];
  /** Saved but not sent. It has to be sent or deleted before a new one. A test send is practice, so it never counts. */
  unsentRequest: RequestRef | null;
  /** Sent, and Pestec hasn't finished: not reported, partly treated, or could not treat. */
  openRequest: RequestRef | null;
};
export type ReviewBoard = {
  locations: ReviewLocation[];
  needsLocation: ReviewSpot[];
  /** Requests still to send. */
  saved: Array<{ id: string; requestNumber: string; address: string }>;
};

const requestRef = (request: SewerBaitingRequestsRecordType | undefined): RequestRef | null => (request
  ? { id: request.id, requestNumber: request.requestNumber ?? '', sentAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '' }
  : null);

export function reviewLocation(location: LocationsRecordType, spots: ReviewSpot[], requests: SewerBaitingRequestsRecordType[]): ReviewLocation {
  const mine = requests.filter(request => [request.locationRecord ?? []].flat().includes(location.id));
  return {
    location: toLocationSummary(location),
    newSpots: spots.filter(spot => spot.state === 'unsent' && !spot.coveredBy && !isOtherPestsOnly(spot)),
    sentSpots: spots.filter(spot => spot.state === 'sent'),
    unsentRequest: requestRef(mine.find(request => !request.sentToPestecAt && !request.demoSentAt)),
    openRequest: requestRef(mine.find(request => isRequestOpen({ sentToPestecAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '', pestecStatus: request.pestecStatus ?? '' }))),
  };
}

export const requestsAt = async (locationIds: string[]) => (locationIds.length
  ? (await zite.sewerBaitingRequests.findAll({ filters: { locationRecord: { in: locationIds } }, limit: 2000, sort: [{ field: 'createdAt', direction: 'desc' }] })).records
  : []);

/** Every location with activity still to decide on, plus activity nobody has filed under a location yet. */
export async function loadReviewBoard(): Promise<ReviewBoard> {
  const waiting = await loadReviewSpots();
  const unsent = waiting.filter(waitsForReview);
  const ids = [...new Set(unsent.map(spot => spot.locationRecordId).filter(Boolean))];
  const [spots, records, requests, notSent] = await Promise.all([
    loadReviewSpots({ locationIds: ids }),
    ids.length ? zite.locations.findAll({ filters: { id: { in: ids } }, limit: 2000 }) : { records: [] },
    requestsAt(ids),
    zite.sewerBaitingRequests.findAll({ filters: { status: 'Not sent' }, fields: ['requestNumber', 'locationOfSewer', 'status', 'pestecStatus'], limit: 2000 }),
  ]);
  const latest = (item: ReviewLocation) => item.newSpots.reduce((time, spot) => (spot.loggedAt > time ? spot.loggedAt : time), '');
  return {
    locations: records.records
      .map(record => reviewLocation(record, spots.filter(spot => spot.locationRecordId === record.id), requests))
      .sort((a, b) => latest(b).localeCompare(latest(a))),
    needsLocation: unsent.filter(spot => !spot.locationRecordId),
    saved: notSent.records.filter(waitsToSend).map(request => ({ id: request.id, requestNumber: request.requestNumber ?? '', address: request.locationOfSewer ?? '' })),
  };
}

export type BatchItemInput = {
  locationRecordId: string;
  /** The new pins the supervisor checked. Any others, such as ones logged since, stay in review. */
  includedIds: string[];
  /** The supervisor saw that Pestec still has an open request here and wants another. */
  confirmOpen: boolean;
  activityLevel?: SignLevel | null;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  additionalInformation?: string;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  photoUrls: string[];
  /** Activity nearby that backs this request. */
  supportingIds?: string[];
};

async function ensureBatch(submissionKey: string, userId: string) {
  const found = await zite.requestBatches.findOne({ filters: { submissionKey } });
  const batch = found ?? (await zite.requestBatches.bulkCreate({ records: [{ sentBy: [userId], submissionKey }], matchOn: ['submissionKey'] })).records[0];
  if (!batch) throw new ZiteError('CONFLICT', 'The batch could not be saved. Try again.');
  if (batch.batchNumber) return { id: batch.id, number: batch.batchNumber };
  const row = await recordSerial('requestBatches', batch.id);
  if (!row) throw new Error('Batch not found when numbering it');
  const year = sfDayOf(row.createdAt ?? new Date().toISOString()).slice(0, 4);
  const number = `BATCH-${year}-${String(row.serial).padStart(4, '0')}`;
  await zite.requestBatches.update({ id: batch.id, record: { batchNumber: number } });
  return { id: batch.id, number };
}

/** Complaints at the location that are still being worked on. The request answers them too. */
async function activeComplaintIds(locationId: string) {
  const { records } = await zite.complaints.findAll({ filters: { locationRecord: locationId }, fields: ['status', 'archived'], limit: 500 });
  return records.filter(complaint => !complaint.archived && complaint.status !== 'Closed').map(complaint => complaint.id);
}

export type RequestPlan = {
  submissionKey: string;
  item: Omit<BatchItemInput, 'locationRecordId' | 'includedIds' | 'confirmOpen' | 'supportingIds'>;
  location: LocationSummary;
  newSpots: ReviewSpot[];
  sentSpots: ReviewSpot[];
  complaintIds: string[];
  /** Activity nearby that backs the request. It stays in review. */
  supporting: ReviewSpot[];
  /** Set when the supervisor placed the source on the map, because nobody logged it. */
  placed: { type: SourceType; exactSpot: string; areaFeet: number | null } | null;
  /** Where Pestec should go. It can differ from the location's own pin. */
  place: { latitude: number; longitude: number; address: string; crossStreet: string; zipCode: string };
  /** Set when Pestec is asked again about places they didn't bait. `whatSDifferent` is Zite's name for "What's Different". */
  repeat?: { previousRequestId: string; whatSDifferent: string };
};

export async function saveRequest({ submissionKey, item, location, newSpots, sentSpots, complaintIds, supporting, placed, place, repeat }: RequestPlan, batchId: string | null, userId: string) {
  const merged = mergeSpots(newSpots);
  const seen = requestFindings(newSpots, supporting);
  const targetIds = new Set<string>();
  if (placed) {
    const id = await resolveTreatmentSite(activitySiteCandidate({ location: place.address, treatmentPoint: placed.type, exactSpot: placed.exactSpot, latitude: place.latitude, longitude: place.longitude, locationRecordId: location.id }));
    if (id) targetIds.add(id);
  }
  // Read the saved association, not an incomplete projection of the activity. Only new physical targets go to this request.
  if (!archiveTablesOn()) {
    const targets = newSpots.filter(spot => !spot.noActivity && ['Catch basin', 'Sewer manhole', 'Burrow'].includes(spot.treatmentPoint));
    if (targets.length) {
      try {
        const rows = await zite.activityAreas.findAll({ filters: { id: { in: targets.map(spot => spot.id) } }, fields: ['treatmentSite'], limit: 500 });
        if (!rows.hasMore) for (const row of rows.records) for (const id of [row.treatmentSite ?? []].flat()) targetIds.add(id);
      } catch (error) { console.warn('Could not read request target sites; request retained.', error); }
    }
  }
  const { records } = await zite.sewerBaitingRequests.bulkCreate({
    records: [{
      locationRecord: [location.id],
      requestBatch: batchId ? [batchId] : null,
      ...(targetIds.size ? { targetSites: [...targetIds] } : {}),
      locationOfSewer: place.address,
      crossStreet: place.crossStreet || null,
      zipCode: place.zipCode || null,
      latitude: place.latitude,
      longitude: place.longitude,
      sourceType: placed?.type ?? null,
      exactSpot: placed?.exactSpot.trim() || null,
      areaFeet: placed?.areaFeet ?? null,
      dateActivityObserved: seen.dateObserved || sfToday(),
      complaint: [...new Set([...merged.complaintIds, ...complaintIds])],
      complaintIdEntered: merged.complaintNumbers[0] ?? null,
      activityArea: [...newSpots, ...sentSpots].map(spot => spot.id),
      observedRodentActivity: seen.signs,
      signLevels: Object.keys(seen.signLevels).length ? JSON.stringify(seen.signLevels) : null,
      activityLevel: seen.activityLevel ?? item.activityLevel ?? null,
      pestsObserved: seen.pests,
      otherActivity: merged.otherActivity || null,
      treeWellsWithActivity: item.treeWellsWithActivity ?? null,
      catchBasinsWithActivity: item.catchBasinsWithActivity ?? null,
      foodAndGarbageSources: item.foodAndGarbageSources?.trim() || null,
      harborageSitesObserved: item.harborageSitesObserved?.trim() || null,
      additionalInformation: item.additionalInformation?.trim() || null,
      photosOrMaps: merged.photos.filter(photo => item.photoUrls.includes(photo.url)).slice(0, 3),
      requestedBy: [userId],
      status: 'Not sent',
      needsResend: false,
      resendCount: 0,
      lastEditedAt: new Date().toISOString(),
      submissionKey,
      ...repeat,
    }],
    matchOn: ['submissionKey'],
  });
  const [request] = records;
  if (!request) throw new ZiteError('CONFLICT', 'Could not save the baiting request. Try again.');
  try {
    await addSupport(request.id, supporting.map(spot => spot.id));
  } catch (error) {
    await deleteRequestWithSupport(request.id).catch(failure => console.error(`Request ${request.id} was left over after its supporting activity failed to save.`, failure));
    throw error;
  }
  return { request, locationId: location.id, spotIds: newSpots.map(spot => spot.id) };
}

/** Whether an earlier request at this location already holds any of the same new activity. */
export async function takenEarlier({ request, locationId, spotIds }: { request: SewerBaitingRequestsRecordType; locationId: string; spotIds: string[] }) {
  const all = await requestsAt([locationId]);
  const order = (item: SewerBaitingRequestsRecordType) => `${new Date(String(item.createdAt ?? 0)).toISOString()} ${item.id}`;
  const mine = all.find(item => item.id === request.id) ?? request;
  return all.some(item => item.id !== request.id && order(item) < order(mine) && [item.activityArea ?? []].flat().some(id => spotIds.includes(id)));
}

/** Emails each request on its own, one after another. One that fails never stops the rest. */
export async function sendEach(saved: readonly SewerBaitingRequestsRecordType[], userId: string) {
  const results: Array<{ id: string; requestNumber: string; address: string; sent: boolean; deliveryReason: string }> = [];
  for (const request of saved) {
    let requestNumber = request.requestNumber ?? '';
    let delivery: { sent: boolean; reason: string };
    try {
      requestNumber = await ensureRequestNumber(request);
      delivery = await sendRequestToPestec(request.id, userId);
    } catch (error) {
      console.error(`Request ${requestNumber || request.id} could not be sent.`, error);
      delivery = { sent: false, reason: 'send_failed' };
    }
    // A retry after the connection dropped finds some already sent. That is a success.
    results.push({ id: request.id, requestNumber, address: request.locationOfSewer ?? '', sent: delivery.sent || delivery.reason === 'already_sent', deliveryReason: delivery.reason });
  }
  return results;
}

/**
 * Saves one request per location and sends Pestec one email for each. Activity, signs and levels are read from
 * the database here, never from the browser. Repeating a batch key sends nothing twice. Callers must check that
 * the user is a supervisor.
 */
export async function sendBatch(input: { submissionKey: string; items: BatchItemInput[] }, user: { id: string }) {
  if (new Set(input.items.map(item => item.locationRecordId)).size !== input.items.length) throw new ZiteError('BAD_REQUEST', 'A location is in this batch twice.');

  // Check every location before saving anything, so a problem with one never leaves half a batch behind.
  const plans = await Promise.all(input.items.map(async item => {
    const submissionKey = `${input.submissionKey}:${item.locationRecordId}`;
    const existing = await zite.sewerBaitingRequests.findOne({ filters: { submissionKey } });
    if (existing) return { submissionKey, existing, item };
    const record = await resolveLocation(item.locationRecordId);
    if (!record) throw new ZiteError('NOT_FOUND', 'One of these locations no longer exists. Refresh the page and try again.');
    const [spots, requests, complaintIds] = await Promise.all([loadReviewSpots({ locationIds: [record.id] }), requestsAt([record.id]), activeComplaintIds(record.id)]);
    const review = reviewLocation(record, spots, requests);
    const newSpots = review.newSpots.filter(spot => item.includedIds.includes(spot.id));
    const name = review.location.address || review.location.locationId;
    if (newSpots.length !== new Set(item.includedIds).size) {
      throw new ZiteError('CONFLICT', `${name}: some of this activity was sent, moved or removed since you opened it. Go back and check it again.`);
    }
    const problem = batchProblem(review.location, newSpots, Boolean(review.unsentRequest));
    if (problem) throw new ZiteError('BAD_REQUEST', `${name}: ${problem}`);
    if (review.openRequest && !item.confirmOpen) {
      throw new ZiteError('CONFLICT', `${name}: Pestec already has ${review.openRequest.requestNumber || 'a request'} here. Tick the box to send another.`);
    }
    const { address, crossStreet, zipCode, latitude, longitude } = review.location;
    const point = mainPoint({ latitude: latitude!, longitude: longitude! }, newSpots)!; // batchProblem checked the pin
    const supportingIds = [...new Set(item.supportingIds ?? [])].filter(id => !item.includedIds.includes(id));
    const supporting = supportingIds.length ? await loadReviewSpots({ ids: supportingIds }) : [];
    const unsupported = supportProblem(supportingIds, supporting, point);
    if (unsupported) throw new ZiteError('CONFLICT', `${name}: ${unsupported}`);
    return { submissionKey, item, location: review.location, newSpots, sentSpots: review.sentSpots, complaintIds, supporting, placed: null, place: { ...point, address, crossStreet, zipCode } };
  }));

  // Two of the chosen locations can be one by now, if they were merged after the page was opened.
  const places = plans.map(plan => (plan.existing ? [plan.existing.locationRecord ?? []].flat()[0] : plan.location.id));
  if (new Set(places).size !== places.length) throw new ZiteError('CONFLICT', 'Two of these locations were merged. Go back and choose again.');

  const batch = await ensureBatch(input.submissionKey, user.id);
  const created: Array<{ request: SewerBaitingRequestsRecordType; locationId: string; spotIds: string[] }> = [];
  try {
    for (const plan of plans) if (!plan.existing) created.push(await saveRequest(plan, batch.id, user.id));
    // Another supervisor may have sent the same activity in the meantime. The earliest request keeps it.
    for (const mine of created) {
      if (await takenEarlier(mine)) throw new ZiteError('CONFLICT', 'Another supervisor just made a request for this activity. Go back and check it again.');
    }
  } catch (error) {
    // Nothing was emailed. Leave no half-made batch, so trying again uses what's on the screen then.
    await Promise.all(created.map(({ request }) => deleteRequestWithSupport(request.id)
      .catch(failure => console.error(`Request ${request.id} was left over from a batch that failed.`, failure))));
    throw error;
  }
  const saved = plans.map(plan => plan.existing ?? created.find(({ locationId }) => locationId === plan.location.id)!.request);
  const requests = await sendEach(saved, user.id);
  const sent = requests.every(request => request.sent);
  if (sent) {
    await zite.requestBatches.update({ id: batch.id, record: { sentAt: new Date().toISOString() } })
      .catch(error => console.error(`Batch ${batch.number} was sent, but its time was not saved.`, error));
  }
  return { requests, sent };
}
