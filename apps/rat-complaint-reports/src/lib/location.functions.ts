import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { findCrossStreet } from './cross-street.server';
import { findBlockLot, readJson } from './parcel.server';

type CensusResponse = {
  result?: { geographies?: { 'Census Tracts'?: Array<{ NAME?: string }> } };
};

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

    const [census, blockLot] = await Promise.all([
      readJson<CensusResponse>(censusUrl),
      findBlockLot(latitude, longitude),
    ]);
    const tractName = census?.result?.geographies?.['Census Tracts']?.[0]?.NAME ?? '';
    const tract = tractName.match(/Census Tract\s+(.+)$/i)?.[1]?.trim() ?? '';

    return { censusTract: tract, blockLot };
  });
