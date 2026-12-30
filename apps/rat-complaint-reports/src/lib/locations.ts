import { haversineFeet } from './baiting-logic';
import { pestecLateWord, pestecTiming } from './pestec-timing';

// One location is one property or one street spot. These rules decide which location something belongs to.

/** Existing locations this close to a pin are offered before a new one is made. */
export const NEARBY_FEET = 500;

/**
 * How the app treats a location. A Property holds complaints. A 'Street spot' has no building of its own, so it
 * links to nearby addresses. Staff never see these two words: they see the type below. The words stay as they
 * are because drafts saved on a phone hold them.
 */
export const LOCATION_KINDS = ['Property', 'Street spot'] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

/** The four types staff see and choose from, on every screen. Each one is a Property or a street spot. */
export const SAVED_LOCATION_TYPES = ['Private property', 'City-owned property', 'Street/Sidewalk', 'Tree well'] as const;
export type LocationType = (typeof SAVED_LOCATION_TYPES)[number];
export const kindOfType = (type: LocationType): LocationKind => (type === 'Street/Sidewalk' || type === 'Tree well' ? 'Street spot' : 'Property');
/** The type of a location when only its kind is known, such as one in a draft saved before there were four types. */
export const plainType = (kind: LocationKind): LocationType => (kind === 'Street spot' ? 'Street/Sidewalk' : 'Private property');
/** The type inside a sentence: "New tree well, same as another pin". */
export const typeNoun = (type: LocationType) => (type === 'Street/Sidewalk' ? 'street or sidewalk location' : type.toLowerCase());

/**
 * The database's Kind option holds the type, under names that are edited by hand: on 2026-12-26 "Street spot"
 * became "Street/Sidewalk", "Property" became "Private Property", and "City Owned Property" and "Treewell" were
 * added. The app can only see an option's name, never its id, so it goes by meaning. A name it doesn't know, or
 * none, is a private property.
 */
export function typeFromStored(value: unknown): LocationType {
  const name = typeof value === 'string' ? value.toLowerCase().replace(/[^a-z]/g, '') : '';
  if (name.includes('treewell')) return 'Tree well';
  if (/street|sidewalk/.test(name)) return 'Street/Sidewalk';
  return /city|publicowned|publicproperty/.test(name) ? 'City-owned property' : 'Private property';
}
export const kindFromStored = (value: unknown): LocationKind => kindOfType(typeFromStored(value));
/** The option names the app saves when the table gives it nothing to go on. */
export const STORED_TYPE_DEFAULTS: Record<LocationType, string> = {
  'Private property': 'Private Property', 'City-owned property': 'City Owned Property', 'Street/Sidewalk': 'Street/Sidewalk', 'Tree well': 'Treewell',
};
/**
 * The option name to save for a type, picked from the names the table's own records use, so a renamed
 * option keeps working: the usual name when records use it, else the most used name of that type.
 */
export function storedType(type: LocationType, inUse: { kind?: unknown; count?: unknown }[] = []): string {
  const names = inUse
    .filter(row => typeof row.kind === 'string' && row.kind.trim() && typeFromStored(row.kind) === type)
    .map(row => ({ name: row.kind as string, count: Number(row.count) || 1 }));
  if (names.some(row => row.name === STORED_TYPE_DEFAULTS[type])) return STORED_TYPE_DEFAULTS[type];
  return names.sort((a, b) => b.count - a.count)[0]?.name ?? STORED_TYPE_DEFAULTS[type];
}

/** Where Pestec should treat. "None" means the pin has nothing to treat; '' means nobody has said yet. */
export const TREATMENT_POINTS = ['Burrow', 'Catch basin', 'Sewer manhole', 'None'] as const;
export type TreatmentPoint = (typeof TREATMENT_POINTS)[number];
/** Pestec baits sewer manholes and tree well burrows, never catch basins. Older records can still say "Catch basin", so it stays readable above. */
export const BAIT_POINTS = ['Sewer manhole', 'Burrow', 'None'] as const satisfies readonly TreatmentPoint[];
/** The choices to offer, with the saved answer kept in view when it is an older one. */
export const baitChoices = (saved: string): readonly TreatmentPoint[] => (isOldPoint(saved) ? ['Catch basin', ...BAIT_POINTS] : BAIT_POINTS);
/** An older answer that Pestec doesn't bait. Someone has to change it before a request goes out. */
export const isOldPoint = (point: string) => point === 'Catch basin';
export const OLD_POINT_PROBLEM = 'Pestec baits sewer manholes and tree well burrows, not catch basins.';
/** What people see. Pestec only treats burrows in tree wells. The stored value stays "Burrow", so use this only when showing one. */
export const TREATMENT_LABELS = { Burrow: 'Tree well burrow', None: 'Nothing' };
export const treatmentPointLabel = (point: string) => (point === 'Burrow' ? TREATMENT_LABELS[point] : point);
/** The same, inside a sentence. */
export const treatmentPointText = (point: string) => treatmentPointLabel(point).toLowerCase();

export type LocationSummary = {
  id: string;
  /** The number staff see. The app makes it, as L- and a number, and nobody types it. */
  locationId: string;
  /** The Location ID printed on a complaint from the older system, when the location came from one. Complaints find their location by it. */
  legacyId: string;
  kind: LocationKind;
  type: LocationType;
  address: string;
  crossStreet: string;
  zipCode: string;
  blockLot: string;
  latitude: number | null;
  longitude: number | null;
};

/** One row of the Locations list: the location and what has happened there. */
export type LocationListItem = LocationSummary & {
  complaints: number;
  /** Complaints still marked Open, the same count as "Open complaints" on the Activity map. */
  openComplaints: number;
  inspections: number;
  /** Baiting requests for this location, sent or not. */
  requests: number;
  unsent: number;
  lastInspected: string;
};

type Point = { latitude: number | null; longitude: number | null };

export const isTreatmentPoint = (value: unknown): value is TreatmentPoint => TREATMENT_POINTS.includes(value as TreatmentPoint);
export const needsTreatment = (point: string) => isTreatmentPoint(point) && point !== 'None';

export const cleanLocationId = (value: string | null | undefined) => (value ?? '').trim().toUpperCase();
/** The letter keeps these apart from the all-number IDs on older PDFs. */
export const appLocationId = (sequence: number) => `L-${1000 + sequence}`;
export const isAppLocationId = (value: string) => /^L-\d+$/.test(cleanLocationId(value));

type LocationNumbers = Pick<LocationSummary, 'locationId'> & { legacyId?: string | null };
/**
 * A location's number from the older system, or ''. Locations made before Legacy ID existed hold that number
 * as their Location ID, so a Location ID the app didn't make counts too.
 */
export const legacyIdOf = (location: LocationNumbers) =>
  cleanLocationId(location.legacyId) || (isAppLocationId(location.locationId) ? '' : cleanLocationId(location.locationId));
/** Whether a number, already cleaned, is this location's Location ID or its legacy ID. */
const hasNumber = (location: LocationNumbers, number: string) => cleanLocationId(location.locationId) === number || legacyIdOf(location) === number;

/** Street names that title case gets wrong. Only these, so nothing is guessed. */
const STREET_SPELLINGS: Record<string, string> = { MACARTHUR: 'MacArthur' };
/** Words that stay in capitals: compass points, the state, a few names, and the labels on demo and GPS-only records. */
const KEEP_CAPITALS = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW', 'CA', 'SF', 'PO', 'PG', 'BART', 'UCSF', 'GPS', 'DEMO', 'TEST']);

/** Joining words in a corner or a description: "16th St and Mission St". */
const SMALL_WORDS = new Set(['AND', 'AT', 'NEAR', 'OF', 'BETWEEN']);

function tidyWord(word: string): string {
  if (KEEP_CAPITALS.has(word)) return word;
  if (SMALL_WORDS.has(word)) return word.toLowerCase();
  if (STREET_SPELLINGS[word]) return STREET_SPELLINGS[word];
  // 47TH becomes 47th. A unit such as 3B or 12A keeps its letter.
  if (/^\d+(ST|ND|RD|TH)$/.test(word)) return word.toLowerCase();
  if (/\d/.test(word)) return word;
  const title = word.charAt(0) + word.slice(1).toLowerCase();
  // McAllister, McCoppin, O'Farrell.
  return title.replace(/^(Mc|O')([a-z])/, (_match, start: string, letter: string) => start + letter.toUpperCase());
}

/**
 * An address typed in capitals, the way complaint PDFs print it, in ordinary case: "884 47TH AVE" becomes
 * "884 47th Ave". An address that already has a lower-case letter was typed that way on purpose and is left alone.
 */
export function tidyAddress(address: string): string {
  const trimmed = address.trim().replace(/\s+/g, ' ');
  if (!/[A-Z]/.test(trimmed) || /[a-z]/.test(trimmed)) return trimmed;
  return trimmed.replace(/[A-Z0-9']+/g, tidyWord);
}

const SUFFIXES: Record<string, string> = {
  STREET: 'ST', AVENUE: 'AVE', AV: 'AVE', BOULEVARD: 'BLVD', DRIVE: 'DR', COURT: 'CT', PLACE: 'PL', ROAD: 'RD', LANE: 'LN',
  TERRACE: 'TER', HIGHWAY: 'HWY', ALLEY: 'ALY', CIRCLE: 'CIR', PLAZA: 'PLZ', NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W',
};

/** An address without its unit, city, punctuation or suffix spelling, for comparing two of them. */
export function addressKey(address: string): string {
  const street = address.toUpperCase()
    .split(',')[0]!
    .replace(/(?:\b(?:APT|APARTMENT|UNIT|STE|SUITE)\b\.?|#)\s*[\w-]+.*$/, '')
    .replace(/[^A-Z0-9 ]+/g, ' ');
  return street.split(/\s+/).filter(Boolean).map(word => SUFFIXES[word] ?? word.replace(/^0+(?=\d)/, '')).join(' ');
}

export const sameAddress = (a: string, b: string) => Boolean(addressKey(a)) && addressKey(a) === addressKey(b);
/** Whether Pestec's words for where a structure is name the request's own address. Its form starts an area report with "street & cross street", and puts the exact spot after a long dash. */
export function atRequestAddress(where: string, request: { locationOfSewer: string; crossStreet?: string }): boolean {
  const place = where.split(' — ')[0]!;
  return sameAddress(place, request.locationOfSewer) || Boolean(request.crossStreet) && sameAddress(place, `${request.locationOfSewer} & ${request.crossStreet}`);
}
const blockLotKey = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]+/g, '').replace(/^0+/, '');
const sameBlockLot = (a: string, b: string) => Boolean(blockLotKey(a)) && blockLotKey(a) === blockLotKey(b);

export function feetBetween(a: Point, b: Point): number | null {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) return null;
  return haversineFeet(a.latitude, a.longitude, b.latitude, b.longitude);
}

export type NearbyLocation<T extends LocationSummary = LocationSummary> = T & { feet: number };

type Named = Point & { location: string; crossStreet?: string | null };
/** A place named by streets, such as Mission St at 16th St. Its cross street is part of its name. */
const isCorner = (location: string) => !/^\s*\d+[A-Z]?\s+\S/i.test(location);
const sameText = (a: string, b: string) => a.trim() === b.trim() || sameAddress(a, b);
const sameName = (a: Named, b: Named) => sameText(a.location, b.location)
  && !(isCorner(b.location) && a.crossStreet?.trim() && b.crossStreet?.trim() && !sameText(a.crossStreet, b.crossStreet));

/** Pins this close can be the same spot, allowing for phone GPS. */
const NUDGE_FEET = 50;
/** Whether an edit names another place, or moves the pin farther than a nudge. */
export const placeChanged = (before: Named, after: Named) => !sameName(before, after) || (feetBetween(before, after) ?? 0) > NUDGE_FEET;

/** Whether an edit took something away from the location it is filed under: to another address, or a pin too far away. */
export function movedAway(before: Named, after: Named, location: LocationSummary): boolean {
  if (!sameName(before, after) && !sameName({ ...location, location: location.address }, after)) return true;
  const pinMoved = before.latitude !== after.latitude || before.longitude !== after.longitude;
  return pinMoved && (feetBetween(after, location) ?? 0) > NEARBY_FEET;
}

/** Locations within 500 feet of a point, nearest first. */
export function nearbyLocations<T extends LocationSummary>(point: Point, locations: readonly T[]): NearbyLocation<T>[] {
  return locations
    .flatMap(location => {
      const feet = feetBetween(point, location);
      return feet !== null && feet <= NEARBY_FEET ? [{ ...location, feet }] : [];
    })
    .sort((a, b) => a.feet - b.feet || a.locationId.localeCompare(b.locationId));
}

export type ComplaintPlace = { locationId: string; address: string; blockLot: string };
export type ComplaintMatch =
  | { type: 'link'; id: string }
  | { type: 'ask'; reason: 'different_address' | 'block_lot' | 'address'; ids: string[] }
  | { type: 'none' };

/**
 * Which location a complaint belongs to. Only a location with the complaint's Location ID, as its legacy ID or
 * its own, at the same address links by itself. Anything less certain is a suggestion for staff to confirm.
 */
export function matchComplaint(complaint: ComplaintPlace, locations: readonly LocationSummary[]): ComplaintMatch {
  const number = cleanLocationId(complaint.locationId);
  const byNumber = number ? locations.find(location => hasNumber(location, number)) : undefined;
  if (byNumber) {
    return sameAddress(byNumber.address, complaint.address)
      ? { type: 'link', id: byNumber.id }
      : { type: 'ask', reason: 'different_address', ids: [byNumber.id] };
  }
  const properties = locations.filter(location => location.kind === 'Property');
  const byBlockLot = properties.filter(location => sameBlockLot(location.blockLot, complaint.blockLot));
  if (byBlockLot.length) return { type: 'ask', reason: 'block_lot', ids: byBlockLot.map(location => location.id) };
  const byAddress = properties.filter(location => sameAddress(location.address, complaint.address));
  if (byAddress.length) return { type: 'ask', reason: 'address', ids: byAddress.map(location => location.id) };
  return { type: 'none' };
}

/** Whether a complaint can be given a new location: it has none yet, or its address was corrected and no longer matches. */
export const offersNewLocation = (address: string, location: { address: string } | null) =>
  Boolean(address.trim()) && !(location && sameAddress(location.address, address));

/** The type of a property, from the location type on a complaint or pin. Parks count as city-owned. */
export const propertyType = (locationType: string): LocationType => (['Park', 'City Owned Property'].includes(locationType) ? 'City-owned property' : 'Private property');

/** The type of a location on the street. Pestec only treats burrows in tree wells, so a burrow there is a tree well. */
export const streetType = (treatmentPoint: string): LocationType => (treatmentPoint === 'Burrow' ? 'Tree well' : 'Street/Sidewalk');

/** The type of a new location for this pin. It is on the street unless it has a street number and isn't a drain or vault. */
export function typeForPin(pin: { location: string; locationType: string; treatmentPoint: string }): LocationType {
  if (isDrain(pin.treatmentPoint)) return 'Street/Sidewalk';
  const property = pin.locationType !== 'Street / Sidewalk'
    && (/^\s*\d+[A-Z]?\s+\S/i.test(pin.location) || ['Business', 'Park', 'City Owned Property'].includes(pin.locationType));
  if (property) return propertyType(pin.locationType);
  return streetType(pin.treatmentPoint);
}
export const kindForPin = (pin: Parameters<typeof typeForPin>[0]): LocationKind => kindOfType(typeForPin(pin));

/** The nearby location a pin most likely means, or null when staff should choose. */
export function likelyLocation(pin: Point & { location: string }, nearby: readonly NearbyLocation[], preferredId = ''): string | null {
  return nearby.find(location => location.id === preferredId)?.id
    ?? nearby.find(location => location.kind === 'Property' && sameAddress(location.address, pin.location))?.id
    ?? null;
}

/** A drain or vault in front of an address is its own location, so the address alone settles nothing. */
export const isDrain = (treatmentPoint: string) => treatmentPoint === 'Catch basin' || treatmentPoint === 'Sewer manhole';

/**
 * What the pin marks: what Pestec should treat for rats, or the catch basin or vault the mosquitoes' water is in.
 * Only for working out its location. What Pestec treats is still the rats answer alone.
 */
export function pointMarked(treatmentPoint: string, waterSource: string): string {
  if (isDrain(treatmentPoint)) return treatmentPoint;
  const water = waterSource.split('Other: ')[0]!.split(', ');
  if (water.includes('Catch basin')) return 'Catch basin';
  return water.includes('PG&E vault') ? 'Sewer manhole' : treatmentPoint;
}

/** What a pin is called when its address couldn't be looked up. */
export const gpsTitle = (latitude: number, longitude: number) => `GPS ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

/** Whether a place is named by an address, not only by its coordinates. A location named by coordinates isn't worth making without someone looking at it. */
export const hasAddress = (place: Point & { location: string }) =>
  Boolean(place.location.trim()) && !(place.latitude !== null && place.longitude !== null && place.location.trim() === gpsTitle(place.latitude, place.longitude));

/**
 * Where a pin that arrived without a location belongs, by the same rules as the Log activity form: the id of the
 * nearby location with its address, 'new' when nothing is close by, or null when a supervisor has to say.
 */
export function autoPlace(pin: Point & { location: string; treatmentPoint: string }, locations: readonly LocationSummary[]): { id: string } | 'new' | null {
  if (pin.latitude === null || pin.longitude === null) return null;
  const nearby = nearbyLocations(pin, locations);
  const likely = isDrain(pin.treatmentPoint) ? null : likelyLocation(pin, nearby);
  if (likely) return { id: likely };
  return nearby.length || !hasAddress(pin) ? null : 'new';
}

/** One inspection is one group of pins sent together, at one location, on one day. */
export const inspectionKey = (groupKey: string, locationRecordId: string, day: string) => `${groupKey}:${locationRecordId}:${day}`;

/**
 * Visits, newest day first. A visit entered on a later day has no time of its own: the saved time is when it
 * was typed in, so it is left out. `dayOf` gives a time's San Francisco day.
 */
export function visitsByDay<T extends { date: string; at: string }>(visits: readonly T[], dayOf: (at: string) => string): T[] {
  return visits
    .map(visit => (visit.at && visit.date && dayOf(visit.at) !== visit.date ? { ...visit, at: '' } : visit))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}

/** Rows by inspection date, newest date first. Rows keep their time order inside a date. */
export function groupByDate<T extends { date: string; time?: string }>(rows: readonly T[]): Array<{ date: string; rows: T[] }> {
  const dates = new Map<string, T[]>();
  for (const row of rows) dates.set(row.date, [...(dates.get(row.date) ?? []), row]);
  return [...dates.entries()].map(([date, items]) => ({ date, rows: items })).sort((a, b) => b.date.localeCompare(a.date));
}

/** Pestec has the request and hasn't treated the location, said they couldn't, or had it closed. */
export const isRequestOpen = (request: { sentToPestecAt: string; pestecStatus: string }) =>
  Boolean(request.sentToPestecAt) && !['Treated', 'Closed'].includes(request.pestecStatus);

/** How a request on a location page stands with Pestec: how it is late, or else what they said. Null shows the request's own status. */
export function locationPestecState(
  request: { status: string; pestecStatus: string; sentAt: string; acknowledgedAt: string; visits: Array<{ dateResponded: string }> },
  now = new Date(),
) {
  const late = pestecLateWord(pestecTiming({
    sentToPestecAt: request.sentAt, emailFirstOpenedAt: '', acknowledgedAt: request.acknowledgedAt,
    pestecStatus: request.pestecStatus, pestecVisits: request.visits,
  }, now));
  return late ?? (request.status === 'Sent to Pestec' && request.pestecStatus ? request.pestecStatus : null);
}

/** Each location is its own request and its own email. */
export const MAX_BATCH_LOCATIONS = 10;
export const MAX_REQUEST_PHOTOS = 3;

/** Why a location can't go in a batch yet, or ''. */
export function batchProblem(location: Point & { address: string }, newSpots: readonly { treatmentPoint: string }[], hasUnsentRequest: boolean): string {
  if (hasUnsentRequest) return 'A request for this location is saved but not sent. Send or delete that one first.';
  if (!newSpots.length) return 'There is no new activity at this location.';
  if (newSpots.some(spot => isOldPoint(spot.treatmentPoint))) return `${OLD_POINT_PROBLEM} Change what to treat for each catch basin.`;
  if (!newSpots.some(spot => needsTreatment(spot.treatmentPoint))) return 'Mark at least one sewer manhole or tree well burrow for Pestec to treat.';
  if (location.latitude === null || location.longitude === null) return 'This location has no pin. Add one on its page first.';
  if (!location.address.trim()) return 'This location has no address. Add one on its page first.';
  return '';
}

/** Locations that share a Location ID or a legacy ID with another. Zite can't enforce unique ids, so staff merge any that slip through. */
export function duplicateLocationIds<T extends LocationNumbers>(locations: readonly T[]) {
  const holders = new Map<string, T[]>();
  for (const location of locations) {
    for (const id of new Set([cleanLocationId(location.locationId), legacyIdOf(location)])) {
      if (id) holders.set(id, [...(holders.get(id) ?? []), location]);
    }
  }
  return [...holders].filter(([, same]) => same.length > 1).map(([locationId, same]) => ({ locationId, locations: same }));
}
