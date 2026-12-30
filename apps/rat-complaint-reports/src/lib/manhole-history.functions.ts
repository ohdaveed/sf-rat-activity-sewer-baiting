import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { loadManholeHistory } from './manhole-history.server';
import { isNodeId } from './structure-ids';

export const getManholeHistory = signedInFn({ method: 'GET', description: 'Looks up a manhole’s past baiting in the city’s open data by its node ID' })
  .validator(z.object({ nodeId: z.string().trim().refine(isNodeId, 'Enter a node ID. It has only numbers.') }))
  .handler(({ data }) => loadManholeHistory(data.nodeId));
