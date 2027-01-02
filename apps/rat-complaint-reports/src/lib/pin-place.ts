import type { DraftPin } from './activity-draft';
import { joinPlaces } from './pest-details';
import { feetBetween, gpsTitle, hasAddress, isDrain, kindOfType, likelyLocation, nearbyLocations, NEARBY_FEET, pointMarked, sameAddress, typeForPin, type LocationKind, type LocationSummary, type LocationType, type NearbyLocation } from './locations';

// Which location each pin in a logging session goes under.

/** A location to be made when the pins are sent. Pins that share a key share the location. */
export type NewPlace = { key: string; kind: LocationKind; type?: LocationType; address: string; crossStreet?: string; zipCode?: string; latitude: number; longitude: number };

/** 'id:…' an existing location, 'new:…' one to make, 'later' it is filed after sending (only when the list of locations couldn't load, or the pin has no address), '' the technician still has to choose. */
export type PlaceChoice = string;

export const pinTitle = (pin: Pick<DraftPin, 'location' | 'latitude' | 'longitude'>) =>
  pin.location.trim() || gpsTitle(pin.latitude, pin.longitude);

/** What a pin is called on the form. The complaint's address is already on the page, so a pin still at it doesn't repeat it. */
export const pinHeading = (pin: Pick<DraftPin, 'location' | 'latitude' | 'longitude'>, complaint: { address: string; latitude: number | null; longitude: number | null } | undefined) =>
  complaint && pin.latitude === complaint.latitude && pin.longitude === complaint.longitude && pin.location === complaint.address ? 'At this location' : pinTitle(pin);

/** Each pest's answers only count while it is picked. Otherwise its questions are hidden. */
const pointOf = (pin: DraftPin) => pointMarked(
  pin.pests.includes('Rats') ? pin.treatmentPoint : '',
  pin.pests.includes('Mosquitoes') && pin.standingWater === 'Yes' ? joinPlaces(pin.waterSources, pin.waterOther) : '',
);

const placeFromPin = (pin: DraftPin): NewPlace => {
  const type = typeForPin({ ...pin, treatmentPoint: pointOf(pin) });
  return {
    key: pin.id, kind: kindOfType(type), type, address: pinTitle(pin), crossStreet: pin.crossStreet || undefined, zipCode: pin.zipCode || undefined,
    latitude: pin.latitude, longitude: pin.longitude,
  };
};

/** The new location behind a key: from the pin it started with, which may have moved, or as saved once that pin was sent. Null while that pin has no address. */
export function newPlace(key: string, pins: readonly DraftPin[], places: Readonly<Record<string, NewPlace>> = {}): NewPlace | null {
  const pin = pins.find(item => item.id === key);
  if (pin) return hasAddress(pin) ? placeFromPin(pin) : null;
  return Object.hasOwn(places, key) ? places[key]! : null;
}

export type PinPlace = { choice: PlaceChoice; nearby: NearbyLocation[]; shared: NewPlace[] };

/**
 * What each pin's location is, and what else it could be. A pin files itself when there is only one sensible
 * answer. When other locations are close by and none has its address, the technician chooses.
 */
export function placePins(
  pins: readonly DraftPin[],
  locations: readonly LocationSummary[] | undefined,
  complaintLocationId = '',
  places: Readonly<Record<string, NewPlace>> = {},
): Map<string, PinPlace> {
  const result = new Map<string, PinPlace>();
  // A pin the technician moved off the complaint's address isn't assumed to belong to its location.
  const made: NewPlace[] = Object.values(places).filter(place => !pins.some(pin => pin.id === place.key));
  for (const pin of pins) {
    const nearby = locations ? nearbyLocations(pin, locations) : [];
    const shared = made.filter(place => place.key !== pin.id && (feetBetween(pin, place) ?? Infinity) <= NEARBY_FEET);
    const choice = chosen(pin, nearby, shared, Boolean(locations)) ?? suggested(pin, nearby, shared, Boolean(locations), pin.atAddress === 'No' ? '' : complaintLocationId);
    result.set(pin.id, { choice, nearby, shared });
    if (choice === `new:${pin.id}` && !made.some(place => place.key === pin.id)) made.push(placeFromPin(pin));
  }
  return result;
}

/**
 * The same, for activity logged from a complaint. A pin at the complaint's own spot belongs to the complaint's
 * location, so nobody is asked. A drain or vault there is its own location, so that one is still asked.
 */
export function placeForComplaint(
  pins: readonly DraftPin[],
  locations: readonly LocationSummary[] | undefined,
  complaint: { locationRecordId: string; latitude: number | null; longitude: number | null } | undefined,
  places: Readonly<Record<string, NewPlace>> = {},
): Map<string, PinPlace & { settled: boolean }> {
  const placed = placePins(pins, locations, complaint?.locationRecordId, places);
  return new Map(pins.map(pin => {
    const place = placed.get(pin.id)!;
    const atComplaint = complaint && isAtPoint(pin, complaint) && !isDrain(pointOf(pin));
    if (!atComplaint) return [pin.id, { ...place, settled: false }];
    if (complaint.locationRecordId) return [pin.id, { ...place, choice: `id:${complaint.locationRecordId}`, settled: true }];
    // Not linked to a location yet: settled when the app finds the answer by itself, and nobody has picked another.
    const own = suggested(pin, place.nearby, place.shared, Boolean(locations), '');
    return [pin.id, { ...place, settled: own !== '' && place.choice === own }];
  }));
}

type ComplaintPoint = { latitude: number | null; longitude: number | null };
const isAtPoint = (pin: DraftPin, complaint: ComplaintPoint) => pin.latitude === complaint.latitude && pin.longitude === complaint.longitude;

/**
 * Whether to ask if the complaint's map point is right. A catch basin, manhole or tree well burrow is out on the street,
 * and can be some way from the address. Once the pin has moved, the question stays so it can be put back.
 */
export function asksAddress(pin: DraftPin, complaint: ComplaintPoint | undefined): boolean {
  if (!complaint || complaint.latitude === null || complaint.longitude === null) return false;
  const point = pointOf(pin);
  return pin.atAddress === 'No' || (isAtPoint(pin, complaint) && (isDrain(point) || point === 'Burrow'));
}

/** What is still missing from that answer. */
export function addressProblem(pin: DraftPin, complaint: ComplaintPoint | undefined): string {
  if (!complaint || !asksAddress(pin, complaint) || !isAtPoint(pin, complaint) || pin.atAddress === 'Yes') return '';
  return pin.atAddress === 'No' ? 'Move the pin to the right spot: tap "Use my location", or the map.' : 'Say whether it is right at this address.';
}

/** What the technician picked, if it still makes sense after the pin moved or another pin was removed. */
function chosen(pin: DraftPin, nearby: readonly NearbyLocation[], shared: readonly NewPlace[], known: boolean): PlaceChoice | null {
  if (pin.place === 'later' && (!known || !hasAddress(pin))) return pin.place;
  if (pin.place === `new:${pin.id}` && hasAddress(pin)) return pin.place;
  if (nearby.some(location => pin.place === `id:${location.id}`)) return pin.place;
  return shared.some(place => pin.place === `new:${place.key}`) ? pin.place : null;
}

function suggested(pin: DraftPin, nearby: readonly NearbyLocation[], shared: readonly NewPlace[], known: boolean, complaintLocationId: string): PlaceChoice {
  // Without the list (no signal), making a new location could repeat one that exists.
  if (!known) return 'later';
  if (!isDrain(pointOf(pin))) {
    const likely = likelyLocation(pin, nearby, complaintLocationId);
    if (likely) return `id:${likely}`;
    const same = shared.find(place => place.kind === 'Property' && sameAddress(place.address, pin.location));
    if (same) return `new:${same.key}`;
  }
  // When it isn't clear which nearby location it belongs to, the technician at the spot says.
  if (nearby.length || shared.length) return '';
  // Its address may still be loading, or couldn't be found. A supervisor files it in Review.
  return hasAddress(pin) ? `new:${pin.id}` : 'later';
}

/** Whether a supervisor sees this pin in Review, so they can file it. Review leaves out pins without rats, and ones with nothing to treat. */
export const reachesReview = (pin: Pick<DraftPin, 'pests' | 'treatmentPoint'>) => pin.pests.includes('Rats') && pin.treatmentPoint !== 'None';

/** The location part of what gets saved for a pin. */
export function placePayload(choice: PlaceChoice, pins: readonly DraftPin[], places: Readonly<Record<string, NewPlace>> = {}): { locationRecordId?: string; newLocation?: NewPlace } {
  if (choice.startsWith('id:')) return { locationRecordId: choice.slice(3) };
  const place = choice.startsWith('new:') ? newPlace(choice.slice(4), pins, places) : null;
  return place ? { newLocation: place } : {};
}

/**
 * One line under a pin's location choices, so the technician can see the app looked for a saved location first.
 * It never stops a send by itself: the choice does that, as before.
 */
export function placeHint(pin: Pick<DraftPin, 'place' | 'pests' | 'treatmentPoint'>, { choice, nearby, shared }: PinPlace, listLoaded: boolean): string {
  if (!listLoaded || pin.place) return '';
  if (choice.startsWith('id:')) return 'Matched to a saved location close by. Choose another if that is wrong.';
  if (choice === 'later') return 'This pin has no address yet. Add one to make a location; if the app can’t match it when saved, it will be saved without a location. Tell a supervisor if it needs to be linked.';
  if (!nearby.length) return shared.length ? '' : `No saved location within ${NEARBY_FEET} feet, so this pin makes a new one.`;
  if (choice) return '';
  return nearby.length === 1
    ? `1 saved location is within ${NEARBY_FEET} feet. Choose it if this is the same location, so it isn’t saved twice.`
    : `${nearby.length} saved locations are within ${NEARBY_FEET} feet. Choose one if this is the same location, so it isn’t saved twice.`;
}
