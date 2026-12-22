import { ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import type { ReviewSpot } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import { canCoverTogether } from './source-request';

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

/** Marks supporting activity as covered by a sent request, or puts it back in Review. Callers must check that the user is a supervisor. */
export async function setCovered({ requestId, activityIds, covered }: { requestId: string; activityIds: string[]; covered: boolean }): Promise<void> {
  const ids = [...new Set(activityIds)];
  const [request, rows, spots] = await Promise.all([
    zite.sewerBaitingRequests.findOne({ id: requestId, fields: ['sentToPestecAt', 'demoSentAt'] }),
    zite.requestSupport.findAll({ filters: { request: requestId }, fields: ['activity'], limit: 500 }),
    loadReviewSpots({ ids }),
  ]);
  if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request.');
  if (covered && !request.sentToPestecAt && !request.demoSentAt) throw new ZiteError('BAD_REQUEST', 'Send this request before marking activity as covered.');
  if (covered && ids.length > 1 && canCoverTogether(spots).length !== spots.length) throw new ZiteError('BAD_REQUEST', 'Mark tree well burrows as covered one at a time.');
  const chosen = rows.records.filter(row => [row.activity ?? []].flat().some(id => ids.includes(id)));
  if (chosen.length !== ids.length) throw new ZiteError('CONFLICT', 'Some of this activity no longer supports the request. Refresh the page and try again.');
  await Promise.all(chosen.map(({ id }) => zite.requestSupport.update({ id, record: { covered } })));
}
