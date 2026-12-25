import { zite, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType } from 'zitejs/db';
import { waitsForReview } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import { addressKey, hasAddress, kindForPin } from './locations';
import { createLocation, loadLocations, removeEmptyInspection, resolveLocation, toLocationSummary, visitFor } from './locations.server';
import { pinMoved, placeAfterMove, placeMoved } from './moved-place';
import { stringList } from './activity-map.server';
import { streetSpotAt } from './source-request';

type User = { id: string; email: string };
type Place = { location: string; crossStreet?: string | null; zipCode?: string | null; latitude: number | null; longitude: number | null };
const firstId = (value: string | string[] | null | undefined) => [value ?? []].flat()[0] ?? '';
/** The same correction sent twice makes one location. */
const keyFor = (id: string, { location, latitude, longitude }: Place) => `moved:${id}:${addressKey(location)}:${latitude},${longitude}`;
const named = ({ locationId, address }: { locationId: string; address: string }) => [locationId, address].filter(Boolean).join(', ');

/**
 * Finds the visit that activity belongs to after its address or pin was corrected. `note` tells the technician where it
 * went. Save `inspection` with the correction, then call `tidy`, so the activity is never saved under the wrong place.
 */
export async function refileMovedActivity(area: ActivityAreasRecordType, place: Place & { locationType?: string | null; treatmentPoint?: string | null; pestsObserved?: unknown; signsObserved?: unknown }, user: User) {
  const before = { location: area.location ?? '', latitude: area.latitude ?? null, longitude: area.longitude ?? null };
  const stays = { change: {}, note: '', tidy: async () => {} };
  if (area.noActivityObserved || !placeMoved(before, place)) return stays;
  const visitId = firstId(area.inspection);
  const visit = visitId ? await zite.inspections.findOne({ id: visitId }) : undefined;
  const [record, locations] = await Promise.all([visit ? resolveLocation(firstId(visit.locationRecord)) : null, loadLocations()]);
  const current = record && toLocationSummary(record);
  const treatmentPoint = (place.treatmentPoint === undefined ? area.treatmentPoint : place.treatmentPoint) ?? '';
  const target = placeAfterMove(before, { ...place, treatmentPoint }, current, locations);
  if (target === null) {
    if (!current) return stays;
    const [spot] = await loadReviewSpots({ ids: [area.id] });
    const listed = spot && waitsForReview({ ...spot, treatmentPoint: treatmentPoint as typeof spot.treatmentPoint, pests: stringList(place.pestsObserved ?? area.pestsObserved), signs: stringList(place.signsObserved) });
    // Review lists only activity Pestec could treat. Without a location, anything else couldn't be found again.
    if (!listed) return { ...stays, note: `It’s still under ${named(current)}. You can move it on that location’s page.` };
    return { change: { inspection: null }, note: 'A supervisor will choose its location in Review.', tidy: () => removeEmptyInspection(visitId) };
  }
  if (target !== 'new' && target.id === current?.id) return stays;
  const location = target === 'new'
    ? await createLocation({ key: keyFor(area.id, place), kind: kindForPin({ location: place.location, locationType: place.locationType ?? '', treatmentPoint }), address: place.location, crossStreet: place.crossStreet ?? '', zipCode: place.zipCode ?? '', latitude: place.latitude, longitude: place.longitude }, user)
    : await resolveLocation(target.id);
  if (!location) return stays;
  return {
    change: { inspection: [await visitFor(area, location)] },
    note: `It’s now under ${named(toLocationSummary(location))}.`,
    tidy: async () => { if (visitId) await removeEmptyInspection(visitId); },
  };
}

/** The location of a baiting request after its address or pin was corrected. Nobody can choose one for it later, so an unclear one is settled here. */
export async function locationForMovedRequest(request: SewerBaitingRequestsRecordType, place: Place, user: User): Promise<{ locationRecord?: string[] }> {
  const before = { location: request.locationOfSewer ?? '', latitude: request.latitude ?? null, longitude: request.longitude ?? null };
  if (!placeMoved(before, place)) return {};
  const [record, locations] = await Promise.all([request.locationRecord ? resolveLocation(firstId(request.locationRecord)) : null, loadLocations()]);
  const current = record && toLocationSummary(record);
  const atSpot = Boolean(request.sourceType) || current?.kind === 'Street spot';
  const target = placeAfterMove(before, { ...place, treatmentPoint: request.sourceType ?? '' }, current, locations);
  if (target && target !== 'new') return target.id === current?.id ? {} : { locationRecord: [target.id] };
  // The pin didn't move, so only the wording of the address was corrected.
  if (!pinMoved(before, place) || place.latitude === null || place.longitude === null) return {};
  const spot = atSpot ? streetSpotAt({ latitude: place.latitude, longitude: place.longitude }, locations) : null;
  if (spot) return { locationRecord: [spot.id] };
  if (!hasAddress(place)) return {};
  const made = await createLocation({
    key: keyFor(request.id, place), kind: atSpot ? 'Street spot' : kindForPin({ location: place.location, locationType: '', treatmentPoint: '' }),
    address: place.location, crossStreet: place.crossStreet ?? '', zipCode: place.zipCode ?? '', latitude: place.latitude, longitude: place.longitude,
  }, user);
  return { locationRecord: [made.id] };
}
