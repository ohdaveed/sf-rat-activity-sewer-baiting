// Signed links for the Pestec treatment form. Keep this file identical in both apps:
// apps/rat-complaint-reports/src/lib/pestec-link.server.ts signs, this app verifies.
// HMAC-SHA256 over the request id, link version and expiry, keyed with the workspace secret
// ZITE_PESTEC_LINK_SECRET. Rotating the secret kills every link; bumping a request's
// Pestec Link Version kills that request's link.

const encoder = new TextEncoder();

const payload = (requestId: string, version: number, exp: number) => `pestec-link:v1:${requestId}:${version}:${exp}`;

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return [...new Uint8Array(signature)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Compares two hex strings in time that does not depend on where they differ. */
function sameHex(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function signPestecLink(secret: string, requestId: string, version: number, exp: number) {
  return hmacHex(secret, payload(requestId, version, exp));
}

export async function verifyPestecSignature(secret: string, link: { requestId: string; v: number; exp: number; sig: string }) {
  const expected = await hmacHex(secret, payload(link.requestId, link.v, link.exp));
  return sameHex(expected, link.sig.toLowerCase());
}

export function buildPestecLinkUrl(baseUrl: string, link: { requestId: string; v: number; exp: number; sig: string }) {
  const params = new URLSearchParams({ v: String(link.v), exp: String(link.exp), sig: link.sig });
  return `${baseUrl.replace(/\/$/, '')}/respond/${encodeURIComponent(link.requestId)}?${params.toString()}`;
}

// The shared activity map link. It signs a different message, so a request link can't open the map and
// the map link can't open a request. Its version and on/off state are one Pestec Options row with this label.
export const MAP_LINK_LABEL = 'Pestec map link';

const mapPayload = (version: number) => `pestec-map:v1:${version}`;

export const signMapLink = (secret: string, version: number) => hmacHex(secret, mapPayload(version));

export async function verifyMapSignature(secret: string, link: { v: number; sig: string }) {
  return sameHex(await signMapLink(secret, link.v), link.sig.toLowerCase());
}

export function buildMapLinkUrl(baseUrl: string, link: { v: number; sig: string }) {
  return `${baseUrl.replace(/\/$/, '')}/map?${new URLSearchParams({ v: String(link.v), sig: link.sig }).toString()}`;
}
