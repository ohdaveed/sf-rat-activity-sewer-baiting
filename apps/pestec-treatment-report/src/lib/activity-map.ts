import { addDays } from './pestec-form';

// What Pestec's activity map shows, and how it is filtered. No database here, so the page can use it.

export const MAP_RANGES = { '30': 'Last 30 days', '90': 'Last 90 days', '365': 'Last 12 months' } as const;
export type MapRange = keyof typeof MAP_RANGES;
export const MAP_DAYS = 365;

type Place = { address: string; exactSpot: string; latitude: number | null; longitude: number | null };

/** Larvae or pupae found in a public catch basin: a treatment failure. */
export type MosquitoSite = Place & {
  id: string;
  kind: 'mosquito';
  day: string;
  found: string;
  level: string;
  /** Times found in 12 months, for a repeat catch basin. 0 otherwise. */
  times: number;
};

export const BAITING_STATUSES = ['Waiting', 'Treated', 'Could not treat'] as const;
export type BaitingStatus = (typeof BAITING_STATUSES)[number];

export type BaitingSite = Place & {
  id: string;
  kind: 'baiting';
  requestNumber: string;
  status: BaitingStatus;
  /** Some places were reported, but not all. */
  started: boolean;
  day: string;
  found: string;
  level: string;
  sentDay: string;
  /** '' once Pestec has finished. */
  dueBy: string;
  instruction: string;
  /** Each place to treat. Empty when the request names none. */
  places: Array<Place & { treat: string }>;
};

export type Site = MosquitoSite | BaitingSite;
export type MapSites = { today: string; mosquito: MosquitoSite[]; baiting: BaitingSite[]; capped: boolean };
export type MapFilters = { mosquito: boolean; baiting: boolean; range: MapRange };
export const DEFAULT_FILTERS: MapFilters = { mosquito: true, baiting: true, range: '365' };

export const statusLabel = (site: Pick<BaitingSite, 'status' | 'started'>) => (site.status === 'Waiting' && site.started ? 'Not finished' : site.status);

/** Baiting still waiting comes first, by due date, and shows whatever the range. Then newest first. */
export function visibleSites(sites: MapSites, filters: MapFilters): Site[] {
  const since = addDays(sites.today, -Number(filters.range));
  const newest = (a: Site, b: Site) => b.day.localeCompare(a.day);
  const waiting = sites.baiting.filter(site => site.status === 'Waiting').sort((a, b) => a.dueBy.localeCompare(b.dueBy));
  const finished = sites.baiting.filter(site => site.status !== 'Waiting' && site.day > since).sort(newest);
  const mosquito = sites.mosquito.filter(site => site.day > since).sort(newest);
  return [...(filters.baiting ? waiting : []), ...[...(filters.mosquito ? mosquito : []), ...(filters.baiting ? finished : [])].sort(newest)];
}

export type SitePin = { key: string; kind: Site['kind']; latitude: number; longitude: number; sites: Site[] };

const hasPin = (place: Place) => place.latitude !== null && place.longitude !== null;

/** Where a site is on the map: each place to treat, or the request's own point when none of them has one. */
const pointsOf = (site: Site): Place[] => {
  const places = site.kind === 'baiting' ? site.places.filter(hasPin) : [];
  return places.length ? places : [site].filter(hasPin);
};

export const isOnMap = (site: Site) => pointsOf(site).length > 0;

/** One pin for each kind at each point, so two findings at one catch basin don't hide each other. */
export function pinsFor(sites: readonly Site[]): SitePin[] {
  const pins = new Map<string, SitePin>();
  for (const site of sites) {
    for (const { latitude, longitude } of pointsOf(site)) {
      const key = `${site.kind}|${latitude!.toFixed(5)}|${longitude!.toFixed(5)}`;
      const pin = pins.get(key) ?? { key, kind: site.kind, latitude: latitude!, longitude: longitude!, sites: [] };
      if (!pin.sites.includes(site)) pin.sites.push(site);
      pins.set(key, pin);
    }
  }
  return [...pins.values()];
}
