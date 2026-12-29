import { PESTEC_APP_URL } from '../../../rat-complaint-reports/src/lib/app-id';
import { EMAIL_MAP, EMAIL_MAP_WIDE, inSanFrancisco, verifyEmailMap } from '../../../rat-complaint-reports/src/lib/email-map-image.server';
import { renderStaticMap } from './static-map';

// Serves the map picture in notice emails. Mail apps load it without signing in, so the signature is the only key.
// OpenStreetMap's tile rules: a User-Agent that names the app, its attribution under the picture (in the email),
// and tiles kept at least 7 days. Workers' cache keeps both the tiles and the finished pictures.

const TILE_URL = 'https://tile.openstreetmap.org';
const USER_AGENT = `SFDPH-VectorTracker/1.0 (+${PESTEC_APP_URL})`;
const WEEK = 7 * 24 * 60 * 60;
const MONTH = 30 * 24 * 60 * 60;
const PIN = /^-?\d{1,3}\.\d{5}$/;

const workersCache = () => (globalThis.caches as unknown as { default?: Cache } | undefined)?.default;

// Some Workers (such as Zite's one-off scripts) throw on the cache. The picture still draws, only uncached.
async function cacheGet(key: string) {
  try { return await workersCache()?.match(key); } catch { return undefined; }
}
async function cachePut(key: string, response: Response) {
  try { await workersCache()?.put(key, response); } catch { /* not cached */ }
}

async function fetchTile(zoom: number, x: number, y: number) {
  const url = `${TILE_URL}/${zoom}/${x}/${y}.png`;
  const kept = await cacheGet(url);
  if (kept) return new Uint8Array(await kept.arrayBuffer());
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!response.ok) throw new Error(`Tile ${zoom}/${x}/${y}: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await cachePut(url, new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Cache-Control': `public, max-age=${WEEK}` } }));
  return bytes;
}

const empty = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function serveEmailMap(request: Request) {
  const url = new URL(request.url);
  const lat = url.searchParams.get('lat') ?? '';
  const lng = url.searchParams.get('lng') ?? '';
  const sig = (url.searchParams.get('sig') ?? '').toLowerCase();
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  if (!PIN.test(lat) || !PIN.test(lng) || !/^[0-9a-f]{32}$/.test(sig)) return empty(404);
  if (!inSanFrancisco(Number(lat), Number(lng))) return empty(404);
  if (!secret || secret.length < 32) {
    console.error('ZITE_PESTEC_LINK_SECRET is missing or shorter than 32 characters; email map pictures cannot be checked.');
    return empty(503);
  }
  if (!(await verifyEmailMap(secret, lat, lng, sig))) return empty(404);

  // The signature names the pin, not the size, and there are only these two sizes, so a link can't ask for a huge picture.
  const wide = url.searchParams.get('size') === 'wide';
  // The same pin always has the same address, so one cached picture serves every email that shows it.
  const cacheKey = `${url.origin}${url.pathname}?lat=${lat}&lng=${lng}&sig=${sig}${wide ? '&size=wide' : ''}`;
  const kept = await cacheGet(cacheKey);
  if (kept) return kept;
  try {
    const png = await renderStaticMap(Number(lat), Number(lng), wide ? EMAIL_MAP_WIDE : EMAIL_MAP, fetchTile);
    const response = new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': `public, max-age=${MONTH}` } });
    await cachePut(cacheKey, response.clone());
    return response;
  } catch (error) {
    console.error('Email map picture failed.', error);
    return empty(502);
  }
}
