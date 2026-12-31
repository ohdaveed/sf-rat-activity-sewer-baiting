import { ZiteError } from 'zitejs/start';
import { zite, type LocationsRecordType, type SewerBaitingRequestsRecordType } from './db.server';
import { mergeSpots, type ReviewSpot } from './activity-groups';
import { requestsAt, reviewLocation, saveRequest, takenEarlier, type RequestPlan } from './activity-review.server';
import { loadReviewSpots } from './activity-spots.server';
import { isOldPoint, needsTreatment, OLD_POINT_PROBLEM, streetType } from './locations';
import { isOtherPestsOnly } from './pest-details';
import { createLocation, loadLocations, resolveLocation, toLocationSummary } from './locations.server';
import { ensureRequestNumber, NO_RATS_PROBLEM, sendRequestToPestec } from './reports.server';
import { deleteRequestWithSupport } from './request-support.server';
import { sourceProblem, streetSpotAt, supportProblem, type SourceType } from './source-request';

// One request for a sewer manhole, tree well burrow or small area, backed by activity nearby.

export type SourceRequestInput = {
  submissionKey: string;
  source:
    | { activityId: string }
    | { type: SourceType; latitude: number; longitude: number; address: string; crossStreet?: string; zipCode?: string; exactSpot?: string; areaFeet?: number };
  supportingIds: string[];
  /** The supervisor saw that Pestec still has an open request here and wants another. */
  confirmOpen: boolean;
  additionalInformation?: string;
  photoUrls: string[];
};

type Source = { logged: ReviewSpot | null; placed: RequestPlan['placed']; place: RequestPlan['place'] };

async function readSource(source: SourceRequestInput['source']): Promise<Source> {
  if ('activityId' in source) {
    const [logged] = await loadReviewSpots({ ids: [source.activityId] });
    if (!logged || logged.state !== 'unsent' || !needsTreatment(logged.treatmentPoint) || logged.latitude === null || logged.longitude === null) {
      throw new ZiteError('CONFLICT', 'This activity was sent, changed or removed since you opened it. Refresh the map and try again.');
    }
    if (isOldPoint(logged.treatmentPoint)) throw new ZiteError('BAD_REQUEST', `${OLD_POINT_PROBLEM} Change what to treat in Review first.`);
    if (isOtherPestsOnly(logged)) throw new ZiteError('BAD_REQUEST', NO_RATS_PROBLEM);
    if (!logged.locationRecordId) throw new ZiteError('CONFLICT', 'Choose a location for this activity in Review first.');
    return { logged, placed: null, place: { latitude: logged.latitude, longitude: logged.longitude, address: logged.location, crossStreet: logged.crossStreet, zipCode: logged.zipCode } };
  }
  return {
    logged: null,
    placed: { type: source.type, exactSpot: source.exactSpot?.trim() ?? '', areaFeet: source.type === 'Area' ? source.areaFeet ?? null : null },
    place: { latitude: source.latitude, longitude: source.longitude, address: source.address.trim(), crossStreet: source.crossStreet?.trim() ?? '', zipCode: source.zipCode?.trim() ?? '' },
  };
}

/** The location a source belongs to, or null when a new street spot is needed. */
async function locationOf({ logged, place }: Source): Promise<LocationsRecordType | null> {
  const id = logged ? logged.locationRecordId : streetSpotAt(place, await loadLocations())?.id;
  if (!id) return null;
  const location = await resolveLocation(id);
  if (!location) throw new ZiteError('NOT_FOUND', 'This location no longer exists. Refresh the map and try again.');
  return location;
}

/** What already stands in the way of a new request for a source, so the page can say so before Send. `checkOtherRequests` still decides. */
export async function requestsHere(source: { locationRecordId: string } | { latitude: number; longitude: number }) {
  const id = 'locationRecordId' in source ? source.locationRecordId : streetSpotAt(source, await loadLocations())?.id;
  const location = id ? await resolveLocation(id) : null;
  if (!location) return { unsentRequest: null, openRequest: null };
  const { unsentRequest, openRequest } = reviewLocation(location, [], await requestsAt([location.id]));
  return { unsentRequest, openRequest };
}

/** Stops a new request where one is saved but not sent, or where Pestec has an open one the supervisor hasn't confirmed. */
export async function checkOtherRequests(location: LocationsRecordType, confirmOpen: boolean, exceptId = '') {
  const { unsentRequest, openRequest } = reviewLocation(location, [], (await requestsAt([location.id])).filter(request => request.id !== exceptId));
  if (unsentRequest) throw new ZiteError('BAD_REQUEST', 'A request for this location is saved but not sent. Send or delete that one first.');
  if (openRequest && !confirmOpen) {
    throw new ZiteError('CONFLICT', `Pestec already has ${openRequest.requestNumber || 'a request'} here. Tick the box to send another.`);
  }
}

async function createRequest(input: SourceRequestInput, user: { id: string; email: string }): Promise<SewerBaitingRequestsRecordType> {
  const source = await readSource(input.source);
  const { logged, placed, place } = source;
  const supportingIds = [...new Set(input.supportingIds)].filter(id => id !== logged?.id);
  const supporting = supportingIds.length ? await loadReviewSpots({ ids: supportingIds }) : [];
  const incomplete = sourceProblem({ source: logged ? { activityId: logged.id } : { ...place, type: placed?.type ?? '', exactSpot: placed?.exactSpot ?? '' }, supportingIds });
  if (incomplete) throw new ZiteError('BAD_REQUEST', incomplete);
  const unsupported = supportProblem(supportingIds, supporting, place);
  if (unsupported) throw new ZiteError('CONFLICT', unsupported);

  const existing = await locationOf(source);
  if (existing) await checkOtherRequests(existing, input.confirmOpen);
  // Nothing is saved before this point, so a refused request leaves no empty location behind.
  const location = existing ?? await createLocation({ key: `source:${input.submissionKey}`, kind: 'Street spot', type: streetType(placed?.type ?? ''), ...place }, user);

  const newSpots = logged ? [logged] : [];
  const atSource = mergeSpots(newSpots);
  const created = await saveRequest({
    submissionKey: input.submissionKey,
    item: {
      foodAndGarbageSources: atSource.foodAndGarbageSources,
      harborageSitesObserved: atSource.harborageSitesObserved,
      treeWellsWithActivity: atSource.treeWellsWithActivity,
      catchBasinsWithActivity: atSource.catchBasinsWithActivity,
      additionalInformation: input.additionalInformation,
      photoUrls: input.photoUrls,
    },
    location: toLocationSummary(location),
    newSpots,
    // Pestec gets one source here, without the location's older activity.
    sentSpots: [],
    complaintIds: [],
    supporting,
    placed,
    place: { ...place, address: place.address || (location.address ?? '') },
  }, null, user.id);
  if (await takenEarlier(created)) {
    await deleteRequestWithSupport(created.request.id);
    throw new ZiteError('CONFLICT', 'Another supervisor just made a request for this activity. Go back and check it again.');
  }
  return created.request;
}

/**
 * Saves one request and emails it to Pestec. Activity is read from the database here, never from the browser.
 * Repeating a submissionKey sends nothing twice. Callers must check that the user is a supervisor.
 */
export async function sendSourceRequest(input: SourceRequestInput, user: { id: string; email: string }) {
  return sendSaved(await zite.sewerBaitingRequests.findOne({ filters: { submissionKey: input.submissionKey } }) ?? await createRequest(input, user), user.id);
}

/** Numbers a saved request and emails it. */
export async function sendSaved(request: SewerBaitingRequestsRecordType, userId: string) {
  const requestNumber = await ensureRequestNumber(request);
  const delivery = await sendRequestToPestec(request.id, userId);
  // A retry after the connection dropped finds it already sent. That is a success.
  return { id: request.id, requestNumber, sent: delivery.sent || delivery.reason === 'already_sent', deliveryReason: delivery.reason };
}
