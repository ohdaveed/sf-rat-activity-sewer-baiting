import type { MapView } from './map-areas';

/** Street level. On a phone this shows about 3 blocks in every direction. */
export const NEAR_ME_ZOOM = 16;
/** Block level for the pin picker: shows the block around the user and its corners (~150 meters each way on a phone). */
export const PICKER_BLOCK_ZOOM = 17;
/**
 * How close the map goes to an address someone searched for. The view they picked stays.
 * Grid: a cell is about 90 pixels wide. Neighborhoods: most of one fits on a phone. Pins: the same as Near me.
 */
export const FOUND_ZOOM: Record<MapView, number> = { grid: 15, neighborhoods: 14, pins: NEAR_ME_ZOOM };
/** A phone that takes longer than this counts as slow, and the map stays citywide. */
export const NEAR_ME_TIMEOUT_MS = 8_000;
/** A location the phone found this recently is used as is, so coming back to the map is quick. */
const NEAR_ME_MAX_AGE_MS = 60_000;

export type NearMePlace = { lat: number; lng: number };
export type NearMeProblem = 'blocked' | 'slow' | 'outside' | 'unavailable';
export type NearMeResult = { ok: true; place: NearMePlace } | { ok: false; problem: NearMeProblem };
/** The part of the browser's location service this needs. */
export type PhoneLocator = Pick<Geolocation, 'getCurrentPosition'>;

/**
 * On a phone the Activity Map opens on Pins around the phone. On a computer it opens on the citywide Grid.
 * A link that asks for Grid or Neighborhoods stays citywide.
 */
export function opensNearPhone({ phone, linkView }: { phone: boolean; linkView: MapView | undefined }): boolean {
  return phone && (linkView === undefined || linkView === 'pins');
}

/**
 * The city limits with a few blocks to spare: the county line in the south, Treasure Island in the north and east,
 * Ocean Beach in the west. Daly City, South San Francisco and Oakland are outside.
 */
export const SF_BOX = { south: 37.7, north: 37.84, west: -122.52, east: -122.35 };
const inSanFrancisco = (latitude: number, longitude: number) =>
  latitude >= SF_BOX.south && latitude <= SF_BOX.north && longitude >= SF_BOX.west && longitude <= SF_BOX.east;

/** Asks the phone where it is. Never rejects: the map opens citywide when there is no place. */
export function findPhone(
  locator: PhoneLocator | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation,
): Promise<NearMeResult> {
  return new Promise(resolve => {
    if (!locator) {
      resolve({ ok: false, problem: 'unavailable' });
      return;
    }
    try {
      locator.getCurrentPosition(
        ({ coords: { latitude, longitude } }) =>
          resolve(inSanFrancisco(latitude, longitude) ? { ok: true, place: { lat: latitude, lng: longitude } } : { ok: false, problem: 'outside' }),
        error => resolve({ ok: false, problem: error.code === error.PERMISSION_DENIED ? 'blocked' : error.code === error.TIMEOUT ? 'slow' : 'unavailable' }),
        { enableHighAccuracy: true, timeout: NEAR_ME_TIMEOUT_MS, maximumAge: NEAR_ME_MAX_AGE_MS },
      );
    } catch {
      resolve({ ok: false, problem: 'unavailable' });
    }
  });
}

const HINTS: Record<NearMeProblem, string> = {
  blocked: 'Location is off.',
  slow: 'Location is slow.',
  outside: "You're outside San Francisco.",
  unavailable: "Location isn't available.",
};

/** One line for when the map could not open around the phone. `moved`: the map is on a searched address or was moved, so it may not show the whole city. */
export const nearMeHint = (problem: NearMeProblem, moved = false) => (moved ? HINTS[problem] : `${HINTS[problem]} Showing the whole city.`);

/**
 * Whether a location answer from the device should move the pin picker to block level.
 * Leaves the map alone if auto-locate is off, a pin or starting point already exists,
 * the person already moved or tapped the map, or the device isn't in San Francisco.
 */
export function pickerAutoTarget({
  autoLocate,
  hasInitialPoint,
  userMoved,
  result,
}: {
  autoLocate: boolean;
  hasInitialPoint: boolean;
  userMoved: boolean;
  result: NearMeResult;
}): NearMePlace | null {
  if (!autoLocate || hasInitialPoint || userMoved || !result.ok) return null;
  return result.place;
}

