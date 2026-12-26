import { signedInFn } from 'zitejs/start';
import { emailMapImage } from './email-map-image.server';
import { SAMPLE_PLACE } from './email-samples';

export const getSampleMapImage = signedInFn({
  method: 'GET',
  description: 'The signed map picture address for the made-up location in the Email samples tab',
}).handler(async () => ({ url: await emailMapImage(SAMPLE_PLACE.latitude, SAMPLE_PLACE.longitude) }));
