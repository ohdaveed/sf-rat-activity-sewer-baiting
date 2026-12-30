import { isAppLocationId, legacyIdOf, type LocationListItem, type LocationType } from './locations';
import { isDemoText } from './review-board';

// Rules for the Locations list that need no server: what a row says, and which rows a search or filter keeps.
// The server sends every location, so these counts and filters cover the whole list, not one page of it.

/** The type filters, by the word each one has in the page address. "property" and "street" are the words older links use. */
export const KIND_FILTERS = ['property', 'city', 'street', 'treewell'] as const;
export type KindFilter = (typeof KIND_FILTERS)[number];
export const TYPE_OF_FILTER: Record<KindFilter, LocationType> = { property: 'Private property', city: 'City-owned property', street: 'Street/Sidewalk', treewell: 'Tree well' };

export type LocationFilters = {
  search: string;
  kind?: KindFilter;
  /** Only locations with activity waiting for a supervisor. */
  toReview?: boolean;
  /** Only locations with a complaint still marked Open. */
  openComplaints?: boolean;
  hideDemo?: boolean;
};

/**
 * The two numbers a location can carry. Ours starts with "L-" and is made by the app. The other is the number
 * printed on a complaint from the older system, which staff still search by. A location made before Legacy ID
 * existed has only the older number until it is given an L- number.
 */
export function locationIds(location: Pick<LocationListItem, 'locationId'> & { legacyId?: string | null }): { appId: string; legacyId: string } {
  const id = location.locationId.trim().toUpperCase();
  return { appId: isAppLocationId(id) ? id : '', legacyId: legacyIdOf(location) };
}

/** "Demo" or "Test" for a location made for practice, by the same rule as the Review page's switch. */
export function demoWord(location: Pick<LocationListItem, 'address'>): 'Demo' | 'Test' | null {
  if (!isDemoText(location.address)) return null;
  return /^\s*test\b/i.test(location.address) ? 'Test' : 'Demo';
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** What has happened at a location: complaints, visits, baiting requests. A count of zero says nothing, so it is left out. */
export function rowSummary(location: Pick<LocationListItem, 'complaints' | 'inspections' | 'requests'>, lastVisited = ''): string {
  return [
    location.complaints && plural(location.complaints, 'complaint'), location.inspections && plural(location.inspections, 'visit'), location.requests && plural(location.requests, 'request'),
    lastVisited && `last visited ${lastVisited}`,
  ].filter(Boolean).join(' · ') || 'No complaints, visits or requests yet';
}

const searchText = (location: LocationListItem) => [location.locationId, location.legacyId, location.address, location.crossStreet, location.zipCode, location.blockLot].join(' ').toLowerCase();

/** Locations that match the search words and aren't hidden as demo. The filter buttons count these. */
export function searchLocations<T extends LocationListItem>(locations: readonly T[], filters: Pick<LocationFilters, 'search' | 'hideDemo'>): T[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
  return locations.filter(location => {
    if (filters.hideDemo && demoWord(location)) return false;
    const text = searchText(location);
    return words.every(word => text.includes(word));
  });
}

/** How many of these locations each filter button would show. */
export function filterCounts(locations: readonly LocationListItem[]) {
  const ofType = (filter: KindFilter) => locations.filter(location => location.type === TYPE_OF_FILTER[filter]).length;
  return {
    all: locations.length,
    property: ofType('property'), city: ofType('city'), street: ofType('street'), treewell: ofType('treewell'),
    toReview: locations.filter(location => location.unsent > 0).length,
    openComplaints: locations.filter(location => location.openComplaints > 0).length,
  };
}

/** The rows to list. Every filter that is on has to match. */
export function filterLocations<T extends LocationListItem>(locations: readonly T[], filters: LocationFilters): T[] {
  return searchLocations(locations, filters).filter(location =>
    (!filters.kind || location.type === TYPE_OF_FILTER[filters.kind])
    && (!filters.toReview || location.unsent > 0)
    && (!filters.openComplaints || location.openComplaints > 0));
}

/** The line above the list: "Showing 15 locations", or "Showing 100 of 240 locations" while more wait behind Show more. */
export function showingText(shown: number, found: number): string {
  return shown < found ? `Showing ${shown} of ${plural(found, 'location')}` : `Showing ${plural(found, 'location')}`;
}
