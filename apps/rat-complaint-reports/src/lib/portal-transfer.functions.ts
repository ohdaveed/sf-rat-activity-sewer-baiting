import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { loadPortalTransfers } from './portal-transfer.server';

export const listPortalTransfers = signedInFn({ method: 'GET', description: 'Lists Cocobear Oil and FourStar Briquet applications for entry in the state pesticide portal' })
  .validator(z.object({ cursor: z.number().int().min(0).max(1_000_000).default(0), all: z.boolean().default(false) }))
  .handler(({ data }) => loadPortalTransfers(data));
