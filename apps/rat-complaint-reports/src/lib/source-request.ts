import { highestLevel } from './activity-groups';
import type { MapActivityAreaItem, MapPestecLocationItem, MapRange } from './activity-map.types';
import { addDays } from './pestec-timing';
import { addressKey, feetBetween, type LocationSummary } from './locations';
import { cutoffDayForRange } from './map-filters';

// A baiting request made from the map: one source or a small area to treat, backed by activity nearby.

/** "Area" is for when nobody knows which catch basin or manhole is the source. */
export const SOURCE_TYPES = ['Catch basin', 'Sewer manhole', 'Burrow', 'Area'] as const;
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

/** Catch basins and manholes technicians logged nearby that are not on a request yet. */
export function suggestedSources(areas: readonly MapActivityAreaItem[], center: SourcePoint, feet: number): Nearby[] {
  return nearest(areas.filter(area => area.state === 'unsent' && !area.noActivityObserved && (area.treatmentPoint === 'Catch basin' || area.treatmentPoint === 'Sewer manhole')), center, feet);
}

/** Activity that can back a request. Activity already sent still counts as evidence. */
export function supportingCandidates(
  areas: readonly MapActivityAreaItem[],
  center: SourcePoint,
  { feet, range, today, sourceId }: { feet: number; range: MapRange; today: string; sourceId?: string },
): Nearby[] {
  const cutoff = cutoffDayForRange(today, range);
  return nearest(areas.filter(area => area.id !== sourceId && !area.noActivityObserved && (!cutoff || area.dateDay >= cutoff)), center, feet);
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
  if (!(SOURCE_TYPES as readonly string[]).includes(source.type)) return 'Say whether this is a catch basin, manhole, tree well burrow or area.';
  if (source.latitude === null || source.longitude === null) return 'Drop a pin on the source.';
  if (!source.address.trim()) return 'Enter the nearest address.';
  if (source.type === 'Area' && !source.crossStreet.trim()) return 'Enter the nearest intersection.';
  if (source.type !== 'Area' && !source.exactSpot.trim()) return 'Say where exactly, such as "NW corner".';
  return supportingIds.length ? '' : 'Tick at least one activity that supports this request.';
}
