// Finds the nearest San Francisco cross street for a point from DataSF's intersection list.
// Google's reverse geocoding almost never returns an intersection for a map tap, so the city list is used instead.

// Street names come from Google ("16th Street") and from the city's intersection list
// ("16TH ST", "03RD ST"), so both are reduced to one key before they are compared.
const streetSuffixes: Record<string, string> = {
  STREET: 'ST', AVENUE: 'AVE', BOULEVARD: 'BLVD', DRIVE: 'DR', ROAD: 'RD', PLACE: 'PL', COURT: 'CT', LANE: 'LN',
  TERRACE: 'TER', ALLEY: 'ALY', HIGHWAY: 'HWY', CIRCLE: 'CIR', PLAZA: 'PLZ', PARKWAY: 'PKWY', EXPRESSWAY: 'EXPY',
  SQUARE: 'SQ', STAIRWAY: 'STWY', STEPS: 'STPS', TUNNEL: 'TUNL',
};
const streetDirections: Record<string, string> = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W' };
const suffixValues = new Set([...Object.values(streetSuffixes), 'WAY', 'ROW', 'LOOP', 'WALK']);

export function streetKey(name: string) {
  return name.toUpperCase().replace(/[.,']/g, '').split(/\s+/).filter(Boolean)
    .map(token => streetSuffixes[token] ?? streetDirections[token] ?? token.replace(/^0+(?=\d)/, ''))
    .join(' ');
}

export function streetBaseKey(key: string) {
  const tokens = key.split(' ');
  return tokens.length > 1 && suffixValues.has(tokens[tokens.length - 1] ?? '') ? tokens.slice(0, -1).join(' ') : key;
}

export function displayStreet(name: string) {
  return name.trim().split(/\s+/).map(token => /^\d/.test(token)
    ? token.replace(/^0+(?=\d)/, '').toLowerCase()
    : token.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join('-')).join(' ');
}

function metersBetween(lat1: number, lng1: number, lat2: number, lng2: number) {
  const dx = (lng2 - lng1) * 111_320 * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const dy = (lat2 - lat1) * 110_540;
  return Math.sqrt(dx * dx + dy * dy);
}

type IntersectionRow = { cnn?: string; street_name_1?: string; street_name_2?: string; latitude?: string; longitude?: string };

async function fetchRows(url: URL): Promise<IntersectionRow[] | null> {
  // DataSF occasionally drops a request, so try once more before giving up.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (response.ok) return await response.json() as IntersectionRow[];
    } catch (error) {
      console.warn('DataSF intersection lookup failed', error);
    }
  }
  return null;
}

export type CrossStreetResult = { crossStreet: string; intersection: string; distanceMeters: number | null; found: boolean };

export async function findCrossStreet(latitude: number, longitude: number, street?: string): Promise<CrossStreetResult> {
  const latSpan = 0.0025;
  const lngSpan = 0.003;
  // DataSF "Intersections by Each Cross Street Permutation" (one row per street pair at each intersection).
  const url = new URL('https://data.sfgov.org/resource/jfxm-zeee.json');
  url.search = new URLSearchParams({
    $select: 'cnn,street_name_1,street_name_2,latitude,longitude',
    $where: `latitude between ${latitude - latSpan} and ${latitude + latSpan} and longitude between ${longitude - lngSpan} and ${longitude + lngSpan}`,
    $limit: '1000',
  }).toString();
  const rows = await fetchRows(url);
  if (!Array.isArray(rows)) return { crossStreet: '', intersection: '', distanceMeters: null, found: false };

  const byCnn = new Map<string, { streets: string[]; distance: number }>();
  for (const row of rows) {
    const lat = Number(row.latitude);
    const lng = Number(row.longitude);
    if (!row.cnn || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const entry = byCnn.get(row.cnn) ?? { streets: [], distance: metersBetween(latitude, longitude, lat, lng) };
    for (const name of [row.street_name_1, row.street_name_2]) {
      if (name && !/^END\b/i.test(name.trim()) && !entry.streets.includes(name.trim())) entry.streets.push(name.trim());
    }
    byCnn.set(row.cnn, entry);
  }
  const intersections = [...byCnn.values()].filter(item => item.streets.length > 1).sort((a, b) => a.distance - b.distance);
  const nearest = intersections[0];
  if (!nearest) return { crossStreet: '', intersection: '', distanceMeters: null, found: false };

  const pinStreet = street?.trim() ? streetKey(street) : '';
  const exact = (name: string) => streetKey(name) === pinStreet;
  const sameName = (name: string) => streetBaseKey(streetKey(name)) === streetBaseKey(pinStreet);
  // Prefer the nearest intersection on the pin's own street, so a mid-block pin gets that block's cross street.
  // The name without its ending is only a fallback: "Lincoln Way" and "Lincoln Blvd" are different streets.
  const at = (matches: (name: string) => boolean) => (pinStreet ? intersections.find(item => item.streets.some(matches)) : undefined);
  const exactCorner = at(exact);
  const onStreet = exactCorner ?? at(sameName);
  if (onStreet) {
    // At 3rd St and 3rd Ave both share the name, so only one of them is the pin's own street.
    const own = onStreet.streets.find(exactCorner ? exact : sameName);
    const others = onStreet.streets.filter(name => name !== own && !exact(name)).map(displayStreet);
    return {
      crossStreet: others.join(' & '),
      intersection: onStreet.streets.map(displayStreet).join(' & '),
      distanceMeters: Math.round(onStreet.distance),
      found: true,
    };
  }
  // No street from Google (a park, a plaza) or a name that does not match: use the nearest corner if it is close.
  if (nearest.distance <= 60) {
    const names = nearest.streets.map(displayStreet).join(' & ');
    return { crossStreet: names, intersection: names, distanceMeters: Math.round(nearest.distance), found: true };
  }
  return { crossStreet: '', intersection: '', distanceMeters: Math.round(nearest.distance), found: false };
}
