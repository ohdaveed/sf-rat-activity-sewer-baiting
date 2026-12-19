import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { findCrossStreet } from './cross-street.server';

type CensusResponse = {
  result?: { geographies?: { 'Census Tracts'?: Array<{ NAME?: string }> } };
};
type ParcelFeature = {
  attributes?: { mapblklot?: string; block_num?: string; lot_num?: string };
  geometry?: { rings?: number[][][] };
};
type ParcelResponse = { features?: ParcelFeature[] };

function containsPoint(rings: number[][][], x: number, y: number) {
  let inside = false;
  for (const ring of rings) {
    let ringInside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] ?? [];
      const [xj, yj] = ring[j] ?? [];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ringInside = !ringInside;
    }
    if (ringInside) inside = !inside;
  }
  return inside;
}

function distanceToParcel(rings: number[][][], x: number, y: number) {
  let minimum = Number.POSITIVE_INFINITY;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j] ?? [];
      const [bx, by] = ring[i] ?? [];
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const projection = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
      const offsetX = x - (ax + projection * dx);
      const offsetY = y - (ay + projection * dy);
      minimum = Math.min(minimum, offsetX * offsetX + offsetY * offsetY);
    }
  }
  return minimum;
}

async function readJson<T>(url: URL): Promise<T | null> {
  try {
    const response = await fetch(url);
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

const publicEmailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+/gi;

function firstPublicEmail(html: string) {
  const normalized = html
    .replace(/&#64;|&#x40;|&commat;/gi, '@')
    .replace(/&#46;|&#x2e;|&period;/gi, '.')
    .replace(/\s*(?:\[at\]|\(at\))\s*/gi, '@')
    .replace(/\s*(?:\[dot\]|\(dot\))\s*/gi, '.');
  const mailto = [...normalized.matchAll(/mailto:([^"'?#\s>]+)/gi)].map(match => {
    try { return decodeURIComponent(match[1] ?? ''); } catch { return match[1] ?? ''; }
  });
  const emails = [...mailto, ...(normalized.match(publicEmailPattern) ?? [])];
  return emails.find(email => !/^(?:example|test|user)@/i.test(email) && email.length <= 254)?.trim() ?? '';
}

async function readHomepageHtml(url: URL) {
  const response = await fetch(url, {
    headers: { Accept: 'text/html,application/xhtml+xml' },
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok || response.status >= 300 || !response.headers.get('content-type')?.includes('text/html')) return '';
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let html = '';
  let bytesRead = 0;
  while (bytesRead < 500_000) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    bytesRead += value.byteLength;
    html += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return html + decoder.decode();
}

export const lookupBusinessEmail = signedInFn({
  method: 'GET',
  description: 'Looks for a public contact email on a business homepage',
})
  .validator(z.object({ website: z.string().url() }))
  .handler(async ({ data }) => {
    try {
      const url = new URL(data.website);
      const hostname = url.hostname.toLowerCase();
      const isPrivateLookingHost = !hostname.includes('.') || hostname === 'localhost' || /\.(?:local|internal|localhost)$/.test(hostname)
        || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.startsWith('[');
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || isPrivateLookingHost || (url.port && !['80', '443'].includes(url.port))) return { email: '' };
      url.pathname = '/';
      url.search = '';
      url.hash = '';
      return { email: firstPublicEmail(await readHomepageHtml(url)) };
    } catch {
      return { email: '' };
    }
  });

export const lookupCrossStreet = signedInFn({
  method: 'GET',
  description: 'Finds the nearest San Francisco cross street for a map pin from the city’s intersection list',
})
  .validator(z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    street: z.string().max(200).optional(),
  }))
  .handler(({ data }) => findCrossStreet(data.latitude, data.longitude, data.street));

export const lookupLocationDetails = signedInFn({
  method: 'GET',
  description: 'Looks up a San Francisco location’s census tract and parcel block and lot',
})
  .validator(z.object({ latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }))
  .handler(async ({ data }) => {
    const { latitude, longitude } = data;
    const censusUrl = new URL('https://geocoding.geo.census.gov/geocoder/geographies/coordinates');
    censusUrl.search = new URLSearchParams({
      x: String(longitude), y: String(latitude), benchmark: 'Public_AR_Current', vintage: 'Current_Current', format: 'json',
    }).toString();

    // A small city GIS envelope is used because this parcel service does not return
    // features for point-only queries. The matching parcel is then chosen by polygon containment.
    const parcelUrl = new URL('https://sfplanninggis.org/arcgiswa/rest/services/PlanningData/MapServer/23/query');
    parcelUrl.search = new URLSearchParams({
      geometry: JSON.stringify({ xmin: longitude - 0.0001, ymin: latitude - 0.0001, xmax: longitude + 0.0001, ymax: latitude + 0.0001, spatialReference: { wkid: 4326 } }),
      geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects',
      outFields: 'mapblklot,block_num,lot_num', returnGeometry: 'true', f: 'json',
    }).toString();

    const [census, parcelData] = await Promise.all([
      readJson<CensusResponse>(censusUrl),
      readJson<ParcelResponse>(parcelUrl),
    ]);
    const tractName = census?.result?.geographies?.['Census Tracts']?.[0]?.NAME ?? '';
    const tract = tractName.match(/Census Tract\s+(.+)$/i)?.[1]?.trim() ?? '';
    const features = parcelData?.features ?? [];
    const parcel = features.find(feature => feature.geometry?.rings && containsPoint(feature.geometry.rings, longitude, latitude))
      ?? features.reduce<ParcelFeature | undefined>((closest, feature) => {
        if (!feature.geometry?.rings) return closest;
        if (!closest?.geometry?.rings) return feature;
        return distanceToParcel(feature.geometry.rings, longitude, latitude) < distanceToParcel(closest.geometry.rings, longitude, latitude) ? feature : closest;
      }, undefined);
    const attributes = parcel?.attributes;
    const blockLot = attributes?.block_num && attributes.lot_num
      ? `${attributes.block_num}/${attributes.lot_num}`
      : attributes?.mapblklot ?? '';

    return { censusTract: tract, blockLot };
  });
