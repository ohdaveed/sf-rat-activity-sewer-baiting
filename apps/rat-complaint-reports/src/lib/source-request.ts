import { highestLevel } from './activity-groups';
import type { MapActivityAreaItem, MapPestecLocationItem, MapRange } from './activity-map.types';
import { addDays } from './pestec-timing';
import { addressKey, feetBetween, isOldPoint, needsTreatment, OLD_POINT_PROBLEM, treatmentPointLabel, type LocationSummary } from './locations';
import { cutoffDayForRange } from './map-filters';
import { isOtherPestsOnly } from './pest-details';

// A baiting request made from the map: one source or a small area to treat, backed by activity nearby.

/** "Area" is for when nobody knows which manhole is the source. A request sent before Dec 30, 2026 can also say "Catch basin". */
export const SOURCE_TYPES = ['Sewer manhole', 'Burrow', 'Area'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SUPPORT_FEET = [150, 300, 500, 1320] as const;
export const DEFAULT_SUPPORT_FEET = 300;
export const DEFAULT_SUPPORT_RANGE: MapRange = '90';
export const MAX_SUPPORT_FEET = 1320;
export const MAX_SUPPORTING = 100;
/** A source pin this close to a street spot is that street spot. */
export const SAME_SPOT_FEET = 25;
export const AREA_FEET = [100, 150, 250, 500] as const;
export const DEFAULT_AREA_REQUEST_FEET = 150;
export const RECENT_BAIT_DAYS = 30;
/** Bait this close to a source is taken to be at that source, allowing for phone GPS. */
export const RECENT_BAIT_FEET = 50;
/** Complaints this close are shown for context. */
export const CONTEXT_FEET = 300;

export type SourcePoint = { latitude: number; longitude: number };

export function initialLocation(choice: 'else' | 'area', areaId: string | undefined, pin: SourcePoint | null, nearby?: Pick<MapActivityAreaItem, 'location' | 'zipCode'>) {
  if (choice === 'else' && areaId) return { latitude: null, longitude: null, address: '', zipCode: '' };
  return { latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null, address: nearby?.location ?? '', zipCode: nearby?.zipCode ?? '' };
}

export type Nearby = MapActivityAreaItem & { feet: number };

function nearest(areas: readonly MapActivityAreaItem[], center: SourcePoint, feet: number): Nearby[] {
  return areas
    .flatMap(area => {
      const away = feetBetween(center, area);
      return away !== null && away <= feet ? [{ ...area, feet: away }] : [];
    })
    .sort((a, b) => a.feet - b.feet || a.id.localeCompare(b.id));
}

/** Logged activity a request can start from: rats at a manhole or tree well burrow, with a pin, that no request deals with yet. */
export const canStartRequest = (area: MapActivityAreaItem) =>
  area.state === 'unsent' && !area.coveredBy && !area.noActivityObserved && !area.otherPestsOnly && needsTreatment(area.treatmentPoint) && !isOldPoint(area.treatmentPoint) && area.latitude !== null && area.longitude !== null;

/** Manholes and tree well burrows technicians logged nearby that are not on a request yet. */
export function suggestedSources(areas: readonly MapActivityAreaItem[], center: SourcePoint, feet: number): Nearby[] {
  return nearest(areas.filter(canStartRequest), center, feet);
}

/** One that can be sent as it is. The server refuses activity with no location. */
export const isReadySource = (area: MapActivityAreaItem) => canStartRequest(area) && Boolean(area.locationRecordId);

/** Why activity can't start a request, for the supervisor who opened the page from it. `fix` is what Review can do about it. Null when it can. */
export function sourceBlock(area: MapActivityAreaItem): { reason: string; fix?: string } | null {
  if (area.noActivityObserved) return { reason: 'No activity was found there.' };
  if (area.otherPestsOnly) return { reason: 'It has no rats or mice, and baiting requests are only for those.' };
  if (area.coveredBy) return { reason: `${area.coveredBy.requestNumber || 'Another request'} already covers it.` };
  if (area.state !== 'unsent') return { reason: `It is already on ${area.requestNumber || 'a baiting request'}.` };
  if (area.treatmentPoint === 'None') return { reason: 'It has nothing for Pestec to treat. You can still tick it as supporting activity.' };
  if (area.latitude === null || area.longitude === null) return { reason: 'It has no pin on the map.' };
  if (!area.locationRecordId) return { reason: 'It needs a location first.', fix: 'Choose its location in Review' };
  if (isOldPoint(area.treatmentPoint)) return { reason: OLD_POINT_PROBLEM, fix: 'Change what to treat in Review' };
  return needsTreatment(area.treatmentPoint) ? null : { reason: 'Nobody has said what Pestec should treat there.', fix: 'Choose what to treat in Review' };
}

const sourceText = (area: MapActivityAreaItem) => [area.location, area.crossStreet, area.zipCode, area.complaintId, area.locationId, treatmentPointLabel(area.treatmentPoint)].join(' ').toLowerCase();

/** Every logged activity a request can start from, anywhere in the city. Nearest first, or newest first when there is no pin to measure from. */
export function findSources(areas: readonly MapActivityAreaItem[], center: SourcePoint | null, search = ''): MapActivityAreaItem[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = areas.filter(area => canStartRequest(area) && words.every(word => sourceText(area).includes(word)));
  return center ? nearest(found, center, Infinity) : found.sort((a, b) => b.dateDay.localeCompare(a.dateDay) || a.id.localeCompare(b.id));
}

/**
 * The ticked activity close enough to back this source. Picking a source across town leaves the old ticks behind.
 * An id the map no longer has is kept, so the server can say that it was moved or removed.
 */
export function supportInReach(ids: readonly string[], areas: readonly MapActivityAreaItem[], source: SourcePoint): string[] {
  const byId = new Map(areas.map(area => [area.id, area]));
  return ids.filter(id => {
    const area = byId.get(id);
    return !area || (feetBetween(source, area) ?? Infinity) <= MAX_SUPPORT_FEET;
  });
}

/** Activity that can back a request. Activity already sent still counts as evidence. */
export function supportingCandidates(
  areas: readonly MapActivityAreaItem[],
  center: SourcePoint,
  { feet, range, today, sourceId }: { feet: number; range: MapRange; today: string; sourceId?: string },
): Nearby[] {
  const cutoff = cutoffDayForRange(today, range);
  return nearest(areas.filter(area => area.id !== sourceId && !area.noActivityObserved && !area.otherPestsOnly && (!cutoff || area.dateDay >= cutoff)), center, feet);
}

/** What Pestec reads about the supporting activity. It gives counts only, never addresses. */
export function supportSummary(items: ReadonlyArray<{ locationRecordId: string; location: string; activityLevel: string }>): string {
  if (!items.length) return '';
  const locations = new Set(items.map(item => item.locationRecordId || addressKey(item.location) || item.location)).size;
  const level = highestLevel(items.map(item => item.activityLevel));
  return `Supported by ${items.length} ${items.length === 1 ? 'activity' : 'activities'} at ${locations} location${locations === 1 ? '' : 's'}${level ? `, highest level ${level}` : ''}`;
}

export function streetSpotAt(point: SourcePoint, locations: readonly LocationSummary[]): LocationSummary | null {
  const [spot] = locations
    .flatMap(location => {
      const feet = location.kind === 'Street spot' ? feetBetween(point, location) : null;
      return feet !== null && feet <= SAME_SPOT_FEET ? [{ location, feet }] : [];
    })
    .sort((a, b) => a.feet - b.feet);
  return spot?.location ?? null;
}

/** The latest day anything was baited within `feet` of the point in the last 30 days, or ''. */
export function recentlyBaited(treatments: readonly MapPestecLocationItem[], center: SourcePoint, feet: number, today: string): string {
  const cutoff = addDays(today, -(RECENT_BAIT_DAYS - 1));
  return treatments.reduce((latest, item) => {
    if (item.treated !== 'Baited' || item.dateDay < cutoff || item.dateDay <= latest) return latest;
    const away = feetBetween(center, item);
    return away !== null && away <= feet ? item.dateDay : latest;
  }, '');
}

export type PlacedSource = { type: string; latitude: number | null; longitude: number | null; address: string; crossStreet: string; exactSpot: string };

/** What still needs filling in before the request can be sent. */
export function sourceProblem({ source, supportingIds }: { source: { activityId: string } | PlacedSource | null; supportingIds: readonly string[] }): string {
  if (!source) return 'Choose what Pestec should treat.';
  if ('activityId' in source) return '';
  if (!(SOURCE_TYPES as readonly string[]).includes(source.type)) return 'Say whether this is a sewer manhole, tree well burrow or area.';
  if (source.latitude === null || source.longitude === null) return 'Drop a pin on the source.';
  if (!source.address.trim()) return 'Enter the nearest address.';
  if (source.type === 'Area' && !source.crossStreet.trim()) return 'Enter the nearest intersection.';
  if (source.type !== 'Area' && !source.exactSpot.trim()) return 'Say where exactly, such as "NW corner".';
  return supportingIds.length ? '' : 'Tick at least one activity that supports this request.';
}

type MaybePoint = { latitude: number | null; longitude: number | null };

/** Checks the chosen evidence against what is saved now. `found` comes from the database, never the browser. */
export function supportProblem(requestedIds: readonly string[], found: ReadonlyArray<MaybePoint & { id: string; noActivity: boolean; pests: readonly string[]; signs: readonly string[]; otherActivity: string }>, source: SourcePoint): string {
  if (requestedIds.length > MAX_SUPPORTING) return `Choose up to ${MAX_SUPPORTING} supporting activities.`;
  const byId = new Map(found.map(item => [item.id, item]));
  const items = requestedIds.map(id => byId.get(id));
  if (items.some(item => !item || item.noActivity || isOtherPestsOnly(item))) return 'Some of the supporting activity was moved or removed. Go back and check it again.';
  const tooFar = items.some(item => { const feet = feetBetween(source, item!); return feet === null || feet > MAX_SUPPORT_FEET; });
  return tooFar ? 'Some of the supporting activity is too far from the source.' : '';
}

/** Where the map link should point: the one place to treat, or the location when there are several or none. */
export function mainPoint(location: SourcePoint | null, newSpots: ReadonlyArray<MaybePoint & { treatmentPoint: string }>): SourcePoint | null {
  const treat = newSpots.filter(spot => needsTreatment(spot.treatmentPoint));
  const [only] = treat;
  if (treat.length !== 1 || !only || only.latitude === null || only.longitude === null) return location;
  return { latitude: only.latitude, longitude: only.longitude };
}

/** What Pestec is asked to do when nobody knows which manhole is the source. The Pestec form says the same. */
export const areaInstruction = (request: { sourceType?: string | null; areaFeet?: number | null; crossStreet?: string | null; locationOfSewer?: string | null }) => (request.sourceType === 'Area'
  ? `Check sewer manholes within ${request.areaFeet || DEFAULT_AREA_REQUEST_FEET} feet of ${request.crossStreet?.trim() || request.locationOfSewer?.trim() || 'the pin'}. Add a card for each one you check.`
  : '');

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

/** Baiting a sewer doesn't treat a tree well burrow, so each burrow is decided on its own. */
export const canCoverTogether = (spots: ReadonlyArray<{ id: string; treatmentPoint: string }>) => spots.filter(spot => spot.treatmentPoint !== 'Burrow').map(spot => spot.id);

export type SendKey = { key: string; content: string };

/**
 * The key a request is sent under. Sending the same request again keeps it, so a lost connection never sends it twice.
 * An edited request gets a new one, so the server checks it instead of answering with the first.
 */
export function sendKey(last: SendKey | null, request: unknown, makeKey: () => string): SendKey {
  const content = JSON.stringify(request);
  return last?.content === content ? last : { key: makeKey(), content };
}
