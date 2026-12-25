import { autoPlace, feetBetween, isDrain, NEARBY_FEET, nearbyLocations, sameAddress, type LocationSummary } from './locations';

// Where something belongs after its address or pin was corrected. Client code imports this.

type Place = { location: string; latitude: number | null; longitude: number | null };

/** A pin this far from where it was, or from its street spot, is another place. */
export const MOVED_FEET = 100;
const over = (feet: number | null, limit: number) => feet !== null && feet > limit;
const addressChanged = (before: Place, after: Place) => before.location.trim() !== after.location.trim() && !sameAddress(before.location, after.location);
export const pinMoved = (before: Place, after: Place) => over(feetBetween(before, after), MOVED_FEET);
export const placeMoved = (before: Place, after: Place) => addressChanged(before, after) || pinMoved(before, after);

/**
 * The location a corrected place belongs to: an id, 'new' when nothing is close by, or null when a person has to say.
 * It stays under `current` unless its pin left, or it no longer has the address it shared with it.
 */
export function placeAfterMove(before: Place, after: Place & { treatmentPoint: string }, current: LocationSummary | null, locations: readonly LocationSummary[]): { id: string } | 'new' | null {
  const newAddress = addressChanged(before, after);
  const match = newAddress && !isDrain(after.treatmentPoint)
    ? nearbyLocations(after, locations).find(location => location.kind === 'Property' && sameAddress(location.address, after.location))
    : undefined;
  if (match) return { id: match.id };
  if (current) {
    const pinLeft = pinMoved(before, after) && over(feetBetween(current, after), current.kind === 'Property' ? NEARBY_FEET : MOVED_FEET);
    const addressLeft = newAddress && current.kind === 'Property' && sameAddress(current.address, before.location);
    if (!pinLeft && !addressLeft) return { id: current.id };
    // The old address with a new pin: one of them is wrong.
    if (sameAddress(current.address, after.location)) return null;
  }
  return autoPlace(after, locations);
}
