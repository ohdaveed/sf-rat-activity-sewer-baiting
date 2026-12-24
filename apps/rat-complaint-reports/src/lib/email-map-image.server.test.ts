import { describe, expect, test } from 'bun:test';
import { EMAIL_MAP_URL, emailMapImage, inSanFrancisco, signEmailMap, verifyEmailMap } from './email-map-image.server';

const SECRET = 'a'.repeat(40);

describe('emailMapImage', () => {
  test('signs the pin, rounded to five decimals, on the Pestec app', async () => {
    const url = await emailMapImage(37.779312345, -122.41931, SECRET);
    expect(url?.startsWith(`${EMAIL_MAP_URL}?lat=37.77931&lng=-122.41931&sig=`)).toBe(true);
    const sig = new URL(url!).searchParams.get('sig')!;
    expect(sig).toMatch(/^[0-9a-f]{32}$/);
    expect(await verifyEmailMap(SECRET, '37.77931', '-122.41931', sig)).toBe(true);
  });

  test('a signature fits only its own pin and secret', async () => {
    const sig = await signEmailMap(SECRET, '37.77931', '-122.41931');
    expect(await verifyEmailMap(SECRET, '37.77932', '-122.41931', sig)).toBe(false);
    expect(await verifyEmailMap('b'.repeat(40), '37.77931', '-122.41931', sig)).toBe(false);
    expect(await verifyEmailMap(SECRET, '37.77931', '-122.41931', sig.slice(0, 31))).toBe(false);
  });

  test('gives no picture without a pin, outside San Francisco, or without the secret', async () => {
    expect(await emailMapImage(null, -122.4, SECRET)).toBeNull();
    expect(await emailMapImage(37.77, undefined, SECRET)).toBeNull();
    expect(await emailMapImage(40.71, -74.0, SECRET)).toBeNull();
    expect(await emailMapImage(37.77, -122.41, '')).toBeNull();
    expect(await emailMapImage(37.77, -122.41, 'short')).toBeNull();
  });

  test('San Francisco includes its corners', () => {
    expect(inSanFrancisco(37.7085, -122.5136)).toBe(true);
    expect(inSanFrancisco(37.8085, -122.3687)).toBe(true);
    expect(inSanFrancisco(37.8716, -122.2727)).toBe(false);
  });
});
