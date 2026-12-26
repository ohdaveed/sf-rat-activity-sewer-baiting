import { signedInFn } from 'zitejs/start';
import { EMAIL_SEAL_URL } from './email-layout';
import { emailMapImage } from './email-map-image.server';
import { SAMPLE_PLACE } from './email-samples';

export const getSampleMapImage = signedInFn({
  method: 'GET',
  description: 'The signed map picture address for the made-up location in the Email samples tab',
}).handler(async () => ({ url: await emailMapImage(SAMPLE_PLACE.latitude, SAMPLE_PLACE.longitude) }));

/**
 * The seal and both sizes of the sample map as data addresses, by the address the emails use. The browser can't read
 * pictures from Pestec's app itself. One that doesn't load is left out.
 */
export const getSamplePictures = signedInFn({
  method: 'GET',
  description: 'The pictures in the email samples, for the WebP download in the Email samples tab',
}).handler(async () => {
  const map = await emailMapImage(SAMPLE_PLACE.latitude, SAMPLE_PLACE.longitude);
  const pictures: Record<string, string> = {};
  await Promise.all([EMAIL_SEAL_URL, ...(map ? [map, `${map}&size=wide`] : [])].map(async url => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      const type = response.headers.get('content-type')?.split(';')[0] ?? '';
      if (!response.ok || !type.startsWith('image/')) throw new Error(`HTTP ${response.status} ${type}`);
      let binary = '';
      for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte);
      pictures[url] = `data:${type};base64,${btoa(binary)}`;
    } catch (error) { console.error('A sample email picture did not load.', error); }
  }));
  return pictures;
});
