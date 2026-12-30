// The small map picture in notice emails. Both apps use this file.
// The Pestec app draws the picture at /api/email-map.png, because it is the external app and mail apps load
// pictures without signing in. The address is signed with ZITE_PESTEC_LINK_SECRET, so it draws only the pins
// our emails name and can't be used to draw maps of anywhere else.
import { PESTEC_APP_URL } from './app-id';

export const EMAIL_MAP_URL = `${PESTEC_APP_URL}/api/email-map.png`;
/** The picture's size in pixels, and the map zoom it is drawn at. */
export const EMAIL_MAP = { width: 256, height: 192, zoom: 17 } as const;
/** The wide picture across the top of the emails Pestec gets. The same signed address draws it when `size=wide` is added. */
export const EMAIL_MAP_WIDE = { width: 592, height: 296, zoom: 17 } as const;

/** Five decimals is about a metre: as exact as a pin needs, and the same pin always gets the same address. */
export const pinText = (value: number) => value.toFixed(5);

/** San Francisco with a margin. Pins outside it get no picture. */
export const inSanFrancisco = (latitude: number, longitude: number) =>
  latitude >= 37.6 && latitude <= 37.85 && longitude >= -122.56 && longitude <= -122.33;

const encoder = new TextEncoder();
const message = (latitude: string, longitude: string) => `email-map:v1:${latitude},${longitude}`;

async function hmacHex(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
  return [...new Uint8Array(signature)].slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export const signEmailMap = (secret: string, latitude: string, longitude: string) => hmacHex(secret, message(latitude, longitude));

export async function verifyEmailMap(secret: string, latitude: string, longitude: string, sig: string) {
  const expected = await signEmailMap(secret, latitude, longitude);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

/**
 * The picture's address for one pin, or null when there is no pin, it is outside San Francisco, or the secret
 * isn't set. Without one the email shows the coordinates and the map link, as before.
 */
export async function emailMapImage(latitude: number | null | undefined, longitude: number | null | undefined, secret = process.env.ZITE_PESTEC_LINK_SECRET) {
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (!inSanFrancisco(latitude, longitude) || !secret || secret.length < 32) return null;
  const lat = pinText(latitude);
  const lng = pinText(longitude);
  const params = new URLSearchParams({ lat, lng, sig: await signEmailMap(secret, lat, lng) });
  return `${EMAIL_MAP_URL}?${params.toString()}`;
}
