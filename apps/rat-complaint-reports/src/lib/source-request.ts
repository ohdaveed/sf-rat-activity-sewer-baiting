import type { MapActivityAreaItem } from './activity-map.types';
import { feetBetween } from './locations';

// A baiting request made from the map: one source or a small area to treat, backed by activity nearby.

export type SourcePoint = { latitude: number; longitude: number };
export type Nearby = MapActivityAreaItem & { feet: number };

function nearest(areas: readonly MapActivityAreaItem[], center: SourcePoint, feet: number): Nearby[] {
  return areas
    .flatMap(area => {
      const away = feetBetween(center, area);
      return away !== null && away <= feet ? [{ ...area, feet: away }] : [];
    })
    .sort((a, b) => a.feet - b.feet || a.id.localeCompare(b.id));
}

/** One request and the activity that backs it. */
export type SupportLink = { id: string; requestNumber: string; supportingIds: string[]; coveredIds: string[]; sent: boolean; pestecStatus: string; baited: boolean };
export type SupportRef = { id: string; requestNumber: string };
export type ActivitySupport = { supports: SupportRef[]; coveredBy: SupportRef | null };

/** Whether a request can take activity off Review. One that failed, or closed with nothing baited, gives it back. */
export const canCover = (request: Pick<SupportLink, 'sent' | 'pestecStatus' | 'baited'>) =>
  request.sent && request.pestecStatus !== 'Could not treat' && (request.pestecStatus !== 'Closed' || request.baited);

/** Worked out each time it is read, so a failed or deleted request puts activity back in Review by itself. */
export function supportByActivity(requests: readonly SupportLink[]): Map<string, ActivitySupport> {
  const found = new Map<string, ActivitySupport>();
  for (const request of requests) {
    const ref = { id: request.id, requestNumber: request.requestNumber };
    for (const id of request.supportingIds) {
      const current = found.get(id) ?? { supports: [], coveredBy: null };
      current.supports.push(ref);
      if (!current.coveredBy && request.coveredIds.includes(id) && canCover(request)) current.coveredBy = ref;
      found.set(id, current);
    }
  }
  return found;
}
