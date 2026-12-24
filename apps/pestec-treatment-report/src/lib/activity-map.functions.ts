import { z } from 'zod';
import { publicFn } from 'zitejs/start';
import { checkMapLink, loadMapSites } from './activity-map.server';

export const mapLinkSchema = z.object({ v: z.number().int().positive(), sig: z.string().regex(/^[0-9a-f]{64}$/) });
export type MapLinkParams = z.infer<typeof mapLinkSchema>;

export const getPestecMap = publicFn({ method: 'GET', description: 'Loads the shared Pestec map (larvae catch basins and baiting requests) for a signed map link' })
  .validator(mapLinkSchema)
  .handler(async ({ data }) => {
    const status = await checkMapLink(data);
    return status === 'ok' ? { status, sites: await loadMapSites() } : { status };
  });
