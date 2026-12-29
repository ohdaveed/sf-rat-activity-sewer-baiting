import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { emailMapImage } from '../../../rat-complaint-reports/src/lib/email-map-image.server';
import { serveEmailMap } from './email-map-route.server';
import { decodePng, encodePng } from './static-map';

const SECRET = 'c'.repeat(40);
const realFetch = globalThis.fetch;
const realSecret = process.env.ZITE_PESTEC_LINK_SECRET;
let tileRequests: Request[] = [];

beforeEach(async () => {
  process.env.ZITE_PESTEC_LINK_SECRET = SECRET;
  tileRequests = [];
  const tile = await encodePng({ width: 256, height: 256, pixels: new Uint8Array(256 * 256 * 3).fill(230) });
  globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    tileRequests.push(new Request(input, init));
    return new Response(tile, { headers: { 'Content-Type': 'image/png' } });
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env.ZITE_PESTEC_LINK_SECRET = realSecret ?? '';
});

describe('serveEmailMap', () => {
  test('draws a signed pin from OpenStreetMap tiles, naming the app', async () => {
    const url = await emailMapImage(37.7793, -122.4193, SECRET);
    const response = await serveEmailMap(new Request(url!));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toContain('public');
    const image = await decodePng(new Uint8Array(await response.arrayBuffer()));
    expect([image.width, image.height]).toEqual([256, 192]);
    expect(tileRequests.length).toBeGreaterThan(0);
    expect(tileRequests.every(request => request.url.startsWith('https://tile.openstreetmap.org/17/'))).toBe(true);
    expect(tileRequests[0]!.headers.get('User-Agent')).toContain('SFDPH-VectorTracker');
  });

  test('draws the wide picture for the same signed pin, and keeps the two sizes apart', async () => {
    const url = await emailMapImage(37.7793, -122.4193, SECRET);
    const wide = await decodePng(new Uint8Array(await (await serveEmailMap(new Request(`${url}&size=wide`))).arrayBuffer()));
    expect([wide.width, wide.height]).toEqual([592, 296]);
    const other = await decodePng(new Uint8Array(await (await serveEmailMap(new Request(`${url}&size=huge`))).arrayBuffer()));
    expect([other.width, other.height]).toEqual([256, 192]);
  });

  test('refuses a changed pin, a bad signature or a pin outside San Francisco, without fetching tiles', async () => {
    const url = new URL((await emailMapImage(37.7793, -122.4193, SECRET))!);
    url.searchParams.set('lat', '37.77931');
    expect((await serveEmailMap(new Request(url))).status).toBe(404);
    expect((await serveEmailMap(new Request('https://x.test/api/email-map.png?lat=37.77930&lng=-122.41930&sig=nothex'))).status).toBe(404);
    expect((await serveEmailMap(new Request('https://x.test/api/email-map.png?lat=40.71280&lng=-74.00600&sig=00000000000000000000000000000000'))).status).toBe(404);
    expect(tileRequests).toHaveLength(0);
  });

  test('says the picture is unavailable while the secret is missing', async () => {
    const url = await emailMapImage(37.7793, -122.4193, SECRET);
    process.env.ZITE_PESTEC_LINK_SECRET = '';
    expect((await serveEmailMap(new Request(url!))).status).toBe(503);
  });

  test('still draws the picture where the Workers cache throws', async () => {
    const g = globalThis as unknown as { caches?: unknown };
    const before = g.caches;
    const boom = async () => { throw new Error('Cache API is not yet supported'); };
    g.caches = { default: { match: boom, put: boom } };
    try {
      const url = await emailMapImage(37.7793, -122.4193, SECRET);
      expect((await serveEmailMap(new Request(url!))).status).toBe(200);
    } finally {
      g.caches = before;
    }
  });

  test('a failed tile gives an error, not a broken picture', async () => {
    globalThis.fetch = mock(async () => new Response('busy', { status: 429 })) as unknown as typeof fetch;
    const url = await emailMapImage(37.7793, -122.4193, SECRET);
    expect((await serveEmailMap(new Request(url!))).status).toBe(502);
  });
});
