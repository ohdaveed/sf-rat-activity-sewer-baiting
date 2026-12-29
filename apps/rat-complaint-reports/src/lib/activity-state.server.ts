import { zite } from './db.server';
import { activityState } from './activity-groups';

type LinkedActivity = { sewerBaitingRequests?: string | string[] | null };
type KnownRequest = { id: string; sentToPestecAt?: unknown };

const requestIds = (area: LinkedActivity) => [area.sewerBaitingRequests ?? []].flat();

/**
 * Where each activity stands with Pestec. A complaint's activity can be on a request that belongs to another complaint,
 * so requests that aren't in `known` are read too. Without them, the page would say sent activity still has to be sent.
 */
export async function loadAreaStates(areas: LinkedActivity[], known: KnownRequest[]) {
  const byId = new Map(known.map(request => [request.id, request]));
  const missing = [...new Set(areas.flatMap(requestIds))].filter(id => !byId.has(id));
  if (missing.length) {
    const { records } = await zite.sewerBaitingRequests.findAll({ filters: { id: { in: missing } }, fields: ['sentToPestecAt'], limit: missing.length });
    for (const request of records) byId.set(request.id, request);
  }
  return (area: LinkedActivity) => {
    // Deleted requests can leave their ids behind, so count only the ones that exist.
    const linked = requestIds(area).flatMap(id => byId.get(id) ?? []);
    return activityState({ sentRequests: linked.filter(request => request.sentToPestecAt).length, openRequestId: linked[0]?.id ?? '' });
  };
}
