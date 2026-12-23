/** A complaint on the queue map. Without a usable pin, latitude and longitude are null and directions use the address. */
export type QueueMapComplaint = {
  id: string;
  complaintId: string;
  address: string;
  crossStreet: string;
  zipCode: string;
  status: string;
  archived: boolean;
  dateReceived: string;
  latitude: number | null;
  longitude: number | null;
};

export type Place = { latitude: number; longitude: number };

export const placeOf = ({ latitude, longitude }: { latitude: number | null; longitude: number | null }): Place | null =>
  (latitude === null || longitude === null ? null : { latitude, longitude });

/** Straight-line miles. The drive is longer. */
export function milesBetween(a: Place, b: Place): number {
  const north = (b.latitude - a.latitude) * 69;
  const east = (b.longitude - a.longitude) * 69 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(north, east);
}

export const milesLabel = (miles: number) => (miles < 0.1 ? 'Less than 0.1 mi' : `${miles.toFixed(miles < 10 ? 1 : 0)} mi`);

/** Nearest first. Complaints without a pin go last, and without a location the order doesn't change. */
export function nearestFirst<T extends QueueMapComplaint>(complaints: readonly T[], me: Place | null): Array<T & { miles: number | null }> {
  const rows = complaints.map(item => {
    const place = placeOf(item);
    return { ...item, miles: me && place ? milesBetween(me, place) : null };
  });
  return me ? rows.sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity) || 0) : rows;
}

/** One pin for each spot, so complaints at the same address don't hide each other. */
export function groupBySpot<T extends QueueMapComplaint>(complaints: readonly T[]) {
  const spots = new Map<string, Place & { items: T[] }>();
  for (const item of complaints) {
    const place = placeOf(item);
    if (!place) continue;
    const key = `${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
    const spot = spots.get(key);
    if (spot) spot.items.push(item);
    else spots.set(key, { ...place, items: [item] });
  }
  return [...spots.values()];
}
