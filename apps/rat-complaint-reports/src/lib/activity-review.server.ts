import { ZiteError } from 'zitejs/start';
import { zite, type LocationsRecordType, type SewerBaitingRequestsRecordType } from 'zitejs/db';
import { mergeSpots, waitsForReview, type ReviewSpot } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import { sfToday } from './complaint-status.server';
import { batchProblem, isRequestOpen, MAX_BATCH_PHOTOS, type LocationSummary } from './locations';
import { resolveLocation, toLocationSummary } from './locations.server';
import { sfDayOf } from './pestec-timing';
import { ensureRequestNumber, sendRequestsToPestec } from './reports.server';
import type { SignLevel } from './sign-levels';

// Supervisor review: locations with activity that hasn't gone to Pestec, sent together as one batch.

export type RequestRef = { id: string; requestNumber: string; sentAt: string };
export type ReviewLocation = {
  location: LocationSummary;
  newSpots: ReviewSpot[];
  /** Activity Pestec already has. It goes along as history. */
  sentSpots: ReviewSpot[];
  /** Saved but not sent. It has to be sent or deleted before a new one. */
  unsentRequest: RequestRef | null;
  /** Sent, and Pestec hasn't finished: not reported, partly treated, or could not treat. */
  openRequest: RequestRef | null;
};
export type ReviewBoard = { locations: ReviewLocation[]; needsLocation: ReviewSpot[]; saved: Array<RequestRef & { address: string; pins: number }> };

const requestRef = (request: SewerBaitingRequestsRecordType | undefined): RequestRef | null => (request
  ? { id: request.id, requestNumber: request.requestNumber ?? '', sentAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '' }
  : null);

function reviewLocation(location: LocationsRecordType, spots: ReviewSpot[], requests: SewerBaitingRequestsRecordType[]): ReviewLocation {
  const mine = requests.filter(request => [request.locationRecord ?? []].flat().includes(location.id));
  return {
    location: toLocationSummary(location),
    newSpots: spots.filter(spot => spot.state === 'unsent'),
    sentSpots: spots.filter(spot => spot.state === 'sent'),
    unsentRequest: requestRef(mine.find(request => !request.sentToPestecAt)),
    openRequest: requestRef(mine.find(request => isRequestOpen({ sentToPestecAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '', pestecStatus: request.pestecStatus ?? '' }))),
  };
}

const requestsAt = async (locationIds: string[]) => (locationIds.length
  ? (await zite.sewerBaitingRequests.findAll({ filters: { locationRecord: { in: locationIds } }, limit: 2000, sort: [{ field: 'createdAt', direction: 'desc' }] })).records
  : []);

/** Every location with activity still to decide on, plus activity nobody has filed under a location yet. */
export async function loadReviewBoard(): Promise<ReviewBoard> {
  const waiting = await loadReviewSpots();
  const unsent = waiting.filter(waitsForReview);
  const ids = [...new Set(unsent.map(spot => spot.locationRecordId).filter(Boolean))];
  const [spots, records, requests] = await Promise.all([
    loadReviewSpots({ locationIds: ids }),
    ids.length ? zite.locations.findAll({ filters: { id: { in: ids } }, limit: 2000 }) : { records: [] },
    requestsAt(ids),
  ]);
  const latest = (item: ReviewLocation) => item.newSpots.reduce((time, spot) => (spot.loggedAt > time ? spot.loggedAt : time), '');
  const saved = new Map<string, ReviewBoard['saved'][number]>();
  for (const spot of waiting) {
    if (spot.state !== 'in_request') continue;
    const current = saved.get(spot.requestId);
    saved.set(spot.requestId, { id: spot.requestId, requestNumber: spot.requestNumber, sentAt: '', address: current?.address ?? spot.location, pins: (current?.pins ?? 0) + 1 });
  }
  return {
    locations: records.records
      .map(record => reviewLocation(record, spots.filter(spot => spot.locationRecordId === record.id), requests))
      .sort((a, b) => latest(b).localeCompare(latest(a))),
    needsLocation: unsent.filter(spot => !spot.locationRecordId),
    saved: [...saved.values()],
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
};

async function ensureBatch(submissionKey: string, userId: string) {
  const found = await zite.requestBatches.findOne({ filters: { submissionKey } });
  const batch = found ?? (await zite.requestBatches.bulkCreate({ records: [{ sentBy: [userId], submissionKey }], matchOn: ['submissionKey'] })).records[0];
  if (!batch) throw new ZiteError('CONFLICT', 'The batch could not be saved. Try again.');
  if (batch.batchNumber) return { id: batch.id, number: batch.batchNumber };
  const { rows } = await zite.sql({ query: `SELECT autonumber_id, created_at FROM "RequestBatches" WHERE id = $1`, params: [batch.id] });
  if (!rows[0]) throw new Error('Batch not found when numbering it');
  const year = sfDayOf(String(rows[0].created_at ?? new Date().toISOString())).slice(0, 4);
  const number = `BATCH-${year}-${String(rows[0].autonumber_id).padStart(4, '0')}`;
  await zite.requestBatches.update({ id: batch.id, record: { batchNumber: number } });
  return { id: batch.id, number };
}

/** Complaints at the location that are still being worked on. The request answers them too. */
async function activeComplaintIds(locationId: string) {
  const { records } = await zite.complaints.findAll({ filters: { locationRecord: locationId }, fields: ['status', 'archived'], limit: 500 });
  return records.filter(complaint => !complaint.archived && complaint.status !== 'Closed').map(complaint => complaint.id);
}

type RequestPlan = { submissionKey: string; item: BatchItemInput; location: LocationSummary; newSpots: ReviewSpot[]; sentSpots: ReviewSpot[]; complaintIds: string[] };

async function saveRequest({ submissionKey, item, location, newSpots, sentSpots, complaintIds }: RequestPlan, batchId: string, userId: string) {
  const merged = mergeSpots(newSpots);
  const { records } = await zite.sewerBaitingRequests.bulkCreate({
    records: [{
      locationRecord: [location.id],
      requestBatch: [batchId],
      locationOfSewer: location.address,
      crossStreet: location.crossStreet || null,
      zipCode: location.zipCode || null,
      latitude: location.latitude,
      longitude: location.longitude,
      dateActivityObserved: merged.dateObserved || sfToday(),
      complaint: [...new Set([...merged.complaintIds, ...complaintIds])],
      complaintIdEntered: merged.complaintNumbers[0] ?? null,
      activityArea: [...newSpots, ...sentSpots].map(spot => spot.id),
      observedRodentActivity: merged.signs,
      signLevels: Object.keys(merged.signLevels).length ? JSON.stringify(merged.signLevels) : null,
      activityLevel: merged.activityLevel ?? item.activityLevel ?? null,
      pestsObserved: merged.pests,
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
    }],
    matchOn: ['submissionKey'],
  });
  if (!records[0]) throw new ZiteError('CONFLICT', 'Could not save the baiting request. Try again.');
  return { request: records[0], locationId: location.id, spotIds: newSpots.map(spot => spot.id) };
}

/** Whether an earlier request at this location already holds any of the same new activity. */
async function takenEarlier({ request, locationId, spotIds }: { request: SewerBaitingRequestsRecordType; locationId: string; spotIds: string[] }) {
  const all = await requestsAt([locationId]);
  const order = (item: SewerBaitingRequestsRecordType) => `${new Date(String(item.createdAt ?? 0)).toISOString()} ${item.id}`;
  const mine = all.find(item => item.id === request.id) ?? request;
  return all.some(item => item.id !== request.id && order(item) < order(mine) && [item.activityArea ?? []].flat().some(id => spotIds.includes(id)));
}

/**
 * Saves one request per location and emails them to Pestec together. Activity, signs and levels are read from
 * the database here, never from the browser. Repeating a batch key sends nothing twice. Callers must check that
 * the user is a supervisor.
 */
export async function sendBatch(input: { submissionKey: string; items: BatchItemInput[] }, user: { id: string }) {
  if (new Set(input.items.map(item => item.locationRecordId)).size !== input.items.length) throw new ZiteError('BAD_REQUEST', 'A location is in this batch twice.');
  if (input.items.reduce((sum, item) => sum + item.photoUrls.length, 0) > MAX_BATCH_PHOTOS) throw new ZiteError('BAD_REQUEST', `One email can carry up to ${MAX_BATCH_PHOTOS} photos. Take some out.`);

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
    return { submissionKey, item, location: review.location, newSpots, sentSpots: review.sentSpots, complaintIds };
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
    await Promise.all(created.map(({ request }) => zite.sewerBaitingRequests.delete({ id: request.id })
      .catch(failure => console.error(`Request ${request.id} was left over from a batch that failed.`, failure))));
    throw error;
  }
  const saved = plans.map(plan => plan.existing ?? created.find(({ locationId }) => locationId === plan.location.id)!.request);
  const requests: Array<{ id: string; requestNumber: string; address: string }> = [];
  for (const request of saved) requests.push({ id: request.id, requestNumber: await ensureRequestNumber(request), address: request.locationOfSewer ?? '' });
  const delivery = await sendRequestsToPestec(saved.map(request => request.id), user.id, batch);
  // A retry after the connection dropped finds everything already sent. That is a success.
  const sent = delivery.sent || delivery.reason === 'already_sent';
  if (delivery.sent) {
    await zite.requestBatches.update({ id: batch.id, record: { sentAt: new Date().toISOString() } })
      .catch(error => console.error(`Batch ${batch.number} was sent, but its time was not saved.`, error));
  }
  return { batchNumber: batch.number, requests, sent, deliveryReason: delivery.reason };
}
