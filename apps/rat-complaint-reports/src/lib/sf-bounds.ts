type Point = { latitude: number | null; longitude: number | null };

export function isInSf(latitude: number, longitude: number) {
  return latitude > 37.6 && latitude < 37.9 && longitude > -122.6 && longitude < -122.3;
}

export const OUTSIDE_SF = 'That spot is outside San Francisco. Choose a spot in the city.';

/** Whether an edit puts the pin outside the city. A pin that was already there can stay, so the rest of an old record can still be edited. */
export function movedOutsideSf(before: Point, after: Point): boolean {
  if (after.latitude === null || after.longitude === null) return false;
  return !isInSf(after.latitude, after.longitude) && (after.latitude !== before.latitude || after.longitude !== before.longitude);
}
