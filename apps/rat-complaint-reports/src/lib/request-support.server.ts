import { ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import type { ReviewSpot } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';

// Activity nearby that backs a request. It has its own table: a link between activity and requests means "sent to Pestec".

/** Repeating this adds nothing twice. Takes up to 100 activities, the most one call can save. */
export async function addSupport(requestId: string, activityIds: readonly string[]) {
  if (!activityIds.length) return;
  const { records } = await zite.requestSupport.bulkCreate({
    records: activityIds.map(id => ({ supportKey: `${requestId}:${id}`, request: [requestId], activity: [id], covered: false })),
    matchOn: ['supportKey'],
  });
  if (records.length !== activityIds.length) throw new ZiteError('CONFLICT', 'The supporting activity could not be saved. Try again.');
}

/** The activity backing a request. Activity deleted since is left out. */
export async function loadSupport(requestId: string): Promise<ReviewSpot[]> {
  const { records } = await zite.requestSupport.findAll({ filters: { request: requestId }, fields: ['activity'], limit: 500 });
  return loadReviewSpots({ ids: records.flatMap(record => [record.activity ?? []].flat()) });
}

/** Deletes a request, then the rows that tied activity to it. */
export async function deleteRequestWithSupport(requestId: string) {
  const { records } = await zite.requestSupport.findAll({ filters: { request: requestId }, fields: ['supportKey'], limit: 500 });
  await zite.sewerBaitingRequests.delete({ id: requestId });
  // A row left behind points at nothing and is ignored, so it must not make the delete look like it failed.
  await Promise.all(records.map(({ id }) => zite.requestSupport.delete({ id })
    .catch(error => console.error(`Support row ${id} was left over from request ${requestId}.`, error))));
}
