import type { DraftPin } from './activity-draft';
import { feetBetween, kindForPin, likelyLocation, nearbyLocations, NEARBY_FEET, sameAddress, type LocationKind, type LocationSummary, type NearbyLocation } from './locations';

// Which location each pin in a logging session goes under.

/** A location to be made when the pins are sent. Pins that share a key share the location. */
export type NewPlace = { key: string; kind: LocationKind; address: string; crossStreet?: string; zipCode?: string; latitude: number; longitude: number };

/** 'id:…' an existing location, 'new:…' one to make, 'later' a supervisor files it, '' the technician still has to choose. */
export type PlaceChoice = string;

export const pinTitle = (pin: Pick<DraftPin, 'location' | 'latitude' | 'longitude'>) =>
  pin.location.trim() || `GPS ${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}`;

/** What to treat only counts while rats are picked. Otherwise that question is hidden. */
const pointOf = (pin: DraftPin) => (pin.pests.includes('Rats') ? pin.treatmentPoint : '');
const isDrain = (pin: DraftPin) => pointOf(pin) === 'Catch basin' || pointOf(pin) === 'Sewer manhole';

const placeFromPin = (pin: DraftPin): NewPlace => ({
  key: pin.id, kind: kindForPin({ ...pin, treatmentPoint: pointOf(pin) }), address: pinTitle(pin), crossStreet: pin.crossStreet || undefined, zipCode: pin.zipCode || undefined,
  latitude: pin.latitude, longitude: pin.longitude,
});

/** The new location behind a key: from the pin it started with, which may have moved, or as saved once that pin was sent. */
export function newPlace(key: string, pins: readonly DraftPin[], places: Readonly<Record<string, NewPlace>> = {}): NewPlace | null {
  const pin = pins.find(item => item.id === key);
  if (pin) return placeFromPin(pin);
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
  const made: NewPlace[] = Object.values(places).filter(place => !pins.some(pin => pin.id === place.key));
  for (const pin of pins) {
    const nearby = locations ? nearbyLocations(pin, locations) : [];
    const shared = made.filter(place => place.key !== pin.id && (feetBetween(pin, place) ?? Infinity) <= NEARBY_FEET);
    const choice = chosen(pin, nearby, shared) ?? suggested(pin, nearby, shared, Boolean(locations), complaintLocationId);
    result.set(pin.id, { choice, nearby, shared });
    if (choice === `new:${pin.id}` && !made.some(place => place.key === pin.id)) made.push(placeFromPin(pin));
  }
  return result;
}

/** What the technician picked, if it still makes sense after the pin moved or another pin was removed. */
function chosen(pin: DraftPin, nearby: readonly NearbyLocation[], shared: readonly NewPlace[]): PlaceChoice | null {
  if (pin.place === 'later' || pin.place === `new:${pin.id}`) return pin.place;
  if (nearby.some(location => pin.place === `id:${location.id}`)) return pin.place;
  return shared.some(place => pin.place === `new:${place.key}`) ? pin.place : null;
}

function suggested(pin: DraftPin, nearby: readonly NearbyLocation[], shared: readonly NewPlace[], known: boolean, complaintLocationId: string): PlaceChoice {
  // Without the list (no signal), making a new location could repeat one that exists.
  if (!known) return 'later';
  // A drain or vault in front of an address is its own location, so the address alone settles nothing.
  if (!isDrain(pin)) {
    const likely = likelyLocation(pin, nearby, complaintLocationId);
    if (likely) return `id:${likely}`;
    const same = shared.find(place => place.kind === 'Property' && sameAddress(place.address, pin.location));
    if (same) return `new:${same.key}`;
  }
  // Dropping a pin is enough to send it. When it isn't clear which nearby location it belongs to, a supervisor picks.
  return nearby.length || shared.length ? 'later' : `new:${pin.id}`;
}

/** The location part of what gets saved for a pin. */
export function placePayload(choice: PlaceChoice, pins: readonly DraftPin[], places: Readonly<Record<string, NewPlace>> = {}): { locationRecordId?: string; newLocation?: NewPlace } {
  if (choice.startsWith('id:')) return { locationRecordId: choice.slice(3) };
  const place = choice.startsWith('new:') ? newPlace(choice.slice(4), pins, places) : null;
  return place ? { newLocation: place } : {};
}
