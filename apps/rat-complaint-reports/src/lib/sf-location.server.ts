// Turns a complaint address or intersection into a map pin, ZIP code, cross street and block/lot
// using free city data. Shared by CSV import, PDF intake and manual entry without a pin.
import { cleanAddressValue, detectIntersection, extractSfZip } from './complaints-csv';
import { findCrossStreet, streetBaseKey, streetKey } from './cross-street.server';
import { findBlockLot, readJson } from './parcel.server';

type EasRow = {
  street_full_street_name?: string;
  zip_code?: string;
  parcel_number?: string;
  latitude?: string;
  longitude?: string;
};
type IntersectionRow = { street_name_1?: string; street_name_2?: string; latitude?: string; longitude?: string };

export type SfLocationInput = {
  address: string;
  crossStreet?: string | null;
  isIntersection?: boolean;
  zipCode?: string | null;
  blockLot?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type SfLocation = {
  latitude: number;
  longitude: number;
  zipCode?: string;
  crossStreet?: string;
  blockLot?: string;
};

export function isInSf(latitude: number, longitude: number) {
  return latitude > 37.6 && latitude < 37.9 && longitude > -122.6 && longitude < -122.3;
}

/** Writes a city parcel number ("0811001") the way manual entry saves it ("0811/001"). */
export function formatBlockLot(parcel: string): string {
  const match = /^(\d{4}[A-Z]?)(\d{3}[A-Z]?)$/i.exec(parcel.trim());
  return match ? `${match[1]}/${match[2]}` : parcel.trim();
}

/** Splits "884 47th Ave Apt 3, San Francisco, CA 94121" into its house number and street. */
export function parseStreetAddress(address: string): { number: string; street: string } | null {
  const line = cleanAddressValue(address)
    .replace(/,?\s*san\s+francisco\b.*$/i, '')
    .replace(/,?\s+ca\b\.?\s*(?:\d{5}(?:-?\d{4})?)?$/i, '')
    .replace(/,?\s+941\d{2}(?:-?\d{4})?$/, '')
    .replace(/[,\s]+(?:#|(?:apt|apartment|unit|suite|ste|room|rm)\b\.?)\s*#?\s*[\w-]*$/i, '')
    .replace(/[,\s]+$/, '');
  const match = /^(\d+)(?:\s*-\s*\d+)?[A-Za-z]?\s+(.+)$/.exec(line);
  return match ? { number: match[1] ?? '', street: match[2] ?? '' } : null;
}

function ordinal(value: number) {
  const suffix = value % 100 >= 11 && value % 100 <= 13 ? 'TH' : (['TH', 'ST', 'ND', 'RD'][value % 10] ?? 'TH');
  return `${value}${suffix}`;
}

/** One spelling per street, so "9 Ave", "9th Avenue" and "09TH AVE" compare equal. */
function sfStreetKey(name: string) {
  return streetKey(name).replace(/^SAINT /, 'ST ').replace(/^\d+(?= |$)/, value => ordinal(Number(value)));
}

function sameStreet(a: string, b: string) {
  const [keyA, keyB] = [sfStreetKey(a), sfStreetKey(b)];
  // A name written without "St" or "Ave" matches either; two different suffixes never match.
  return keyA === keyB || keyA === streetBaseKey(keyB) || streetBaseKey(keyA) === keyB;
}

/** Start of the street name as the city stores it: 1st-9th have a leading zero ("03RD ST"). */
function cityNamePrefix(street: string) {
  const first = sfStreetKey(street).split(' ')[0] ?? '';
  if (/^\d(?:ST|ND|RD|TH)$/.test(first)) return `0${first}`;
  // "S" is stored as "SOUTH" and "ST" as "SAINT", so only the first letter is safe to search by.
  return /^(?:N|S|E|W|ST)$/.test(first) ? first.charAt(0) : first;
}

async function fetchCityRows<T>(dataset: string, params: Record<string, string>): Promise<T[]> {
  const url = new URL(`https://data.sfgov.org/resource/${dataset}.json`);
  url.search = new URLSearchParams(params).toString();
  // DataSF occasionally drops a request, so try once more before giving up.
  const rows = await readJson<T[]>(url) ?? await readJson<T[]>(url);
  return Array.isArray(rows) ? rows : [];
}

const escapeSoql = (value: string) => value.replace(/'/g, "''");

async function findAddress(number: string, street: string, zipCode: string) {
  const rows = await fetchCityRows<EasRow>('ramy-di5m', {
    $select: 'address,street_full_street_name,zip_code,parcel_number,latitude,longitude',
    $where: `address_number = '${number}' AND upper(street_full_street_name) like '${escapeSoql(cityNamePrefix(street))}%'`,
    $order: 'address',
    $limit: '1000',
  });
  let matches = rows.filter(row => row.street_full_street_name && sameStreet(row.street_full_street_name, street)
    && isInSf(Number(row.latitude), Number(row.longitude)));
  const isOneStreet = () => new Set(matches.map(row => row.street_full_street_name)).size === 1;
  if (!isOneStreet() && zipCode) matches = matches.filter(row => row.zip_code === zipCode);
  // "500 3rd" could be 3rd St or 3rd Ave. A missing pin is better than one on the wrong street.
  const first = matches[0];
  if (!first || !isOneStreet()) return null;
  return {
    latitude: Number(first.latitude),
    longitude: Number(first.longitude),
    street: first.street_full_street_name ?? street,
    zipCode: first.zip_code?.trim(),
    blockLot: formatBlockLot(matches.find(row => row.parcel_number)?.parcel_number ?? ''),
  };
}

async function findIntersection(street1: string, street2: string) {
  if (!street1 || !street2) return null;
  const [a, b] = [street1, street2].map(street => escapeSoql(cityNamePrefix(street)));
  const rows = await fetchCityRows<IntersectionRow>('jfxm-zeee', {
    $select: 'street_name_1,street_name_2,latitude,longitude',
    $where: `(upper(street_name_1) like '${a}%' AND upper(street_name_2) like '${b}%') OR (upper(street_name_1) like '${b}%' AND upper(street_name_2) like '${a}%')`,
    $limit: '1000',
  });
  const hit = rows.find(row => {
    const [n1, n2] = [row.street_name_1 ?? '', row.street_name_2 ?? ''];
    return isInSf(Number(row.latitude), Number(row.longitude))
      && ((sameStreet(n1, street1) && sameStreet(n2, street2)) || (sameStreet(n1, street2) && sameStreet(n2, street1)));
  });
  return hit ? { latitude: Number(hit.latitude), longitude: Number(hit.longitude) } : null;
}

/**
 * Finds the pin and any missing cross street or block/lot. Values already present are kept, and an
 * existing pin is never moved. Returns null when there is no pin and the address cannot be matched.
 */
export async function resolveSfLocation(input: SfLocationInput): Promise<SfLocation | null> {
  const givenCross = input.crossStreet?.trim() ?? '';
  const givenBlockLot = input.blockLot?.trim() ?? '';
  const intersection = detectIntersection(input.address, givenCross);
  const isIntersection = Boolean(input.isIntersection) || intersection.isIntersection;
  const parsed = parseStreetAddress(input.address);
  const pin = typeof input.latitude === 'number' && typeof input.longitude === 'number'
    ? { latitude: input.latitude, longitude: input.longitude }
    : null;

  if (isIntersection) {
    // A corner is in the street, not on a parcel, so block/lot stays as given.
    const point = pin ?? await findIntersection(intersection.street1, intersection.street2);
    return point && { ...point, crossStreet: givenCross || intersection.street2 || undefined, blockLot: givenBlockLot || undefined };
  }

  const found = !pin && parsed
    ? await findAddress(parsed.number, parsed.street, extractSfZip(input.zipCode ?? '', input.address))
    : null;
  const point = pin ?? found;
  if (!point) return null;

  const { latitude, longitude } = point;
  const [crossStreet, blockLot] = await Promise.all([
    givenCross || findCrossStreet(latitude, longitude, found?.street ?? parsed?.street).then(cross => cross.crossStreet),
    givenBlockLot || found?.blockLot || findBlockLot(latitude, longitude),
  ]);
  return { latitude, longitude, zipCode: found?.zipCode || undefined, crossStreet: crossStreet || undefined, blockLot: blockLot || undefined };
}
