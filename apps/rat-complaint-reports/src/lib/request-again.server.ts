import { ZiteError } from 'zitejs/start';
import { zite, type SewerBaitingRequestsRecordType } from './db.server';
import { saveRequest } from './activity-review.server';
import { loadReviewSpots } from './activity-spots.server';
import type { BaitingRequestDetail } from './baiting.types';
import { treatmentPointLabel } from './locations';
import { resolveLocation, toLocationSummary } from './locations.server';
import { loadPestecResponses } from './pestec-staff.server';
import { loadRequestedPoints } from './reports.server';
import { canAskAgain, differentText, lastTimeText, missedPlaces, SOURCE_PLACE, type RequestAgainInput } from './request-again';
import { deleteRequestWithSupport, loadSupport } from './request-support.server';
import type { SourceType } from './source-request';
import { checkOtherRequests, sendSaved } from './source-request.server';

// A second request for places Pestec reported on but didn't bait.

const idsOf = (value: string | string[] | null | undefined) => [value ?? []].flat();

/** The places a request asked for, which of them weren't baited, and whether Pestec can be asked again. */
export async function readMissed(request: SewerBaitingRequestsRecordType) {
  const [places, visits] = await Promise.all([loadRequestedPoints(request), loadPestecResponses([request.id])]);
  const missed = missedPlaces(places, visits);
  // An area names no places. An older request with no place, area or location has nothing to copy.
  const canCopy = Boolean(places.length || request.sourceType === 'Area') && idsOf(request.locationRecord).length > 0;
  const canAsk = canCopy && canAskAgain({
    sent: Boolean(request.sentToPestecAt || request.demoSentAt),
    pestecStatus: request.pestecStatus ?? '',
    baited: visits.some(visit => visit.locations.some(row => row.treated === 'Baited')),
    missed: missed.count,
  });
  return { places, visits, missed, canAsk };
}

const findRepeat = (requestId: string) => zite.sewerBaitingRequests.findOne({ filters: { previousRequestId: requestId } });
const refOf = (request: SewerBaitingRequestsRecordType) => ({ id: request.id, requestNumber: request.requestNumber ?? '' });

/** The requests before and after this one, and what a supervisor can still do about places Pestec didn't bait. */
export async function loadAgainDetail(request: SewerBaitingRequestsRecordType, supervisor: boolean): Promise<Pick<BaitingRequestDetail, 'askAgain' | 'canSettle' | 'previousRequest' | 'nextRequest'>> {
  const [previous, next] = await Promise.all([
    request.previousRequestId ? zite.sewerBaitingRequests.findOne({ id: request.previousRequestId }) : undefined,
    findRepeat(request.id),
  ]);
  const links = { previousRequest: previous ? refOf(previous) : null, nextRequest: next ? { ...refOf(next), sent: Boolean(next.sentToPestecAt) } : null };
  if (!supervisor || next || !(request.sentToPestecAt || request.demoSentAt)) return { ...links, askAgain: null, canSettle: false };
  const { places, visits, missed, canAsk } = await readMissed(request);
  return {
    ...links,
    askAgain: canAsk ? {
      message: lastTimeText(request.requestNumber ?? 'the last one', visits),
      places: places.filter(({ id }) => missed.sure.includes(id) || missed.unsure.includes(id)).map(place => ({
        id: place.id,
        label: [treatmentPointLabel(place.structureType), place.location, place.exactSpot].filter(Boolean).join(', '),
        sure: missed.sure.includes(place.id),
      })),
    } : null,
    canSettle: request.pestecStatus === 'Treated' && missed.count > 0 && !request.closeReason,
  };
}

/** Says a partly treated request needs nothing more. It stays Treated. Callers must check that the user is a supervisor. */
export async function settleMissedPlaces({ requestId, reason }: { requestId: string; reason: string }): Promise<void> {
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request.');
  if (request.pestecStatus !== 'Treated') throw new ZiteError('CONFLICT', 'Pestec hasn’t treated any of this request. Close this request instead.');
  if (!(await loadAgainDetail(request, true)).canSettle) throw new ZiteError('CONFLICT', 'There is nothing left to decide on this request. Refresh the page to see what changed.');
  await zite.sewerBaitingRequests.update({ id: requestId, record: { closeReason: reason } });
}

async function createRepeat(submissionKey: string, input: RequestAgainInput, user: { id: string }) {
  const old = await zite.sewerBaitingRequests.findOne({ id: input.requestId });
  if (!old) throw new ZiteError('NOT_FOUND', 'No such baiting request.');
  const { places, missed, canAsk } = await readMissed(old);
  if (!canAsk) throw new ZiteError('CONFLICT', 'Pestec can only be asked again about locations that weren’t baited.');
  const chosen = places.length ? [...new Set(input.placeIds)] : [];
  if (places.length && !chosen.length) throw new ZiteError('BAD_REQUEST', 'Choose at least one location.');
  if (chosen.some(id => !missed.sure.includes(id) && !missed.unsure.includes(id))) throw new ZiteError('CONFLICT', 'Pestec already baited one of these locations. Refresh the page and choose again.');

  const location = await resolveLocation(idsOf(old.locationRecord)[0]!);
  if (!location) throw new ZiteError('NOT_FOUND', 'This location no longer exists. Log the activity again to send a new request.');
  await checkOtherRequests(location, input.confirmOpen, old.id);

  const activityIds = chosen.filter(id => id !== SOURCE_PLACE);
  const [newSpots, supporting] = await Promise.all([loadReviewSpots({ ids: activityIds }), loadSupport(old.id)]);
  if (newSpots.length !== activityIds.length) throw new ZiteError('CONFLICT', 'Some of this activity was removed or archived. Refresh the page and choose again.');
  const latitude = old.latitude ?? location.latitude;
  const longitude = old.longitude ?? location.longitude;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') throw new ZiteError('BAD_REQUEST', 'This request has no map pin. Edit it and add one first.');

  const { request } = await saveRequest({
    submissionKey,
    item: {
      activityLevel: old.activityLevel as 'Low' | 'Moderate' | 'High' | undefined,
      foodAndGarbageSources: old.foodAndGarbageSources,
      harborageSitesObserved: old.harborageSitesObserved,
      treeWellsWithActivity: old.treeWellsWithActivity,
      catchBasinsWithActivity: old.catchBasinsWithActivity,
      additionalInformation: input.additionalInformation,
      photoUrls: newSpots.flatMap(spot => spot.photos.map(photo => photo.url)).slice(0, 3),
    },
    location: toLocationSummary(location),
    newSpots,
    // Places already baited stay off the new request.
    sentSpots: [],
    complaintIds: idsOf(old.complaint),
    supporting,
    placed: old.sourceType === 'Area' || chosen.includes(SOURCE_PLACE)
      ? { type: old.sourceType as SourceType, exactSpot: old.exactSpot ?? '', areaFeet: old.areaFeet ?? null }
      : null,
    place: { latitude, longitude, address: old.locationOfSewer ?? '', crossStreet: old.crossStreet ?? '', zipCode: old.zipCode ?? '' },
    repeat: { previousRequestId: old.id, whatSDifferent: differentText(input.different, input.differentNote) },
  }, null, user.id);
  return request;
}

/** Whether another supervisor's second request for the same one was saved first. */
async function askedEarlier(mine: SewerBaitingRequestsRecordType) {
  const { records } = await zite.sewerBaitingRequests.findAll({ filters: { previousRequestId: mine.previousRequestId }, limit: 50 });
  const order = (item: SewerBaitingRequestsRecordType) => `${new Date(String(item.createdAt ?? 0)).toISOString()} ${item.id}`;
  const saved = records.find(item => item.id === mine.id) ?? mine;
  return records.some(item => item.id !== mine.id && order(item) < order(saved));
}

/**
 * Saves a second request and emails it to Pestec. Each request is asked again only once: a second tap finds the first
 * one, and of two saved at the same moment the later is removed before anything is sent. Callers must check that the
 * user is a supervisor.
 */
export async function requestAgain(input: RequestAgainInput, user: { id: string }) {
  const existing = await findRepeat(input.requestId);
  if (existing) return sendSaved(existing, user.id);
  // Its own key, so saving can't replace what another supervisor just wrote.
  const made = await createRepeat(`again:${input.requestId}:${crypto.randomUUID()}`, input, user);
  if (await askedEarlier(made)) {
    await deleteRequestWithSupport(made.id);
    throw new ZiteError('CONFLICT', 'Another supervisor just asked Pestec again. Refresh the page to see the new request.');
  }
  return sendSaved(made, user.id);
}
