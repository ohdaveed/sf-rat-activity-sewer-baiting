import { addDays } from './pestec-timing';
import { DEFAULT_MAP_FILTERS, hasValidCoordinates } from './map-filters';
import { SF_NEIGHBORHOODS } from './sf-neighborhoods';
import type { MapLayer, MapRange, MapRecord } from './activity-map.types';

/**
 * Area views for the activity map: records counted in grid cells or neighborhoods,
 * compared with the period before. Pure, so it runs in tests and in the browser.
 */

export const MAP_VIEWS = ['grid', 'neighborhoods', 'pins'] as const;
export type MapView = (typeof MAP_VIEWS)[number];
export const DEFAULT_MAP_VIEW: MapView = 'grid';

/** What an area view counts. Pestec treatments stay on the pin view. */
export const AREA_MEASURES = ['areas', 'complaints', 'requests'] as const satisfies readonly MapLayer[];
export type AreaMeasure = (typeof AREA_MEASURES)[number];
export const DEFAULT_AREA_MEASURE: AreaMeasure = 'areas';

export type AreaMeasureLabels = { option: string; plural: string; one: string };
const AREA_MEASURE_LABELS: Record<AreaMeasure, AreaMeasureLabels> = {
  areas: { option: 'Activity', plural: 'activity records', one: 'activity record' },
  complaints: { option: 'Complaints', plural: 'complaints', one: 'complaint' },
  requests: { option: 'Baiting requests', plural: 'baiting requests', one: 'baiting request' },
};

const PEST_WORDS: Record<string, string> = { Rats: 'rat', Mosquitoes: 'mosquito', Cockroaches: 'cockroach' };

/** What to call the records an area view counts. Activity takes the name of the picked pest. */
export function areaMeasureLabels(measure: AreaMeasure, pest: string): AreaMeasureLabels {
  const labels = AREA_MEASURE_LABELS[measure];
  const word = measure === 'areas' && PEST_WORDS[pest];
  return word ? { ...labels, plural: `${word} ${labels.plural}`, one: `${word} ${labels.one}` } : labels;
}

/** The records an area view counts, out of those that match the filters. A visit that found nothing isn't activity. */
export function recordsForMeasure(records: MapRecord[], measure: AreaMeasure): MapRecord[] {
  return records.filter(record => record.kind === measure && !(record.kind === 'areas' && record.noActivityObserved));
}

/** How many days a view opens with. One month is too few records for an area to say much, but plenty of pins. */
export const defaultRangeFor = (view: MapView): MapRange => (view === 'pins' ? DEFAULT_MAP_FILTERS.range : '90');

/** The range to save in the address. Without one, each view opens with its own, so only a range someone picked is saved. */
export function rangeForLink({ view, nextView, range, nextRange, inLink }: {
  view: MapView; nextView: MapView; range: MapRange; nextRange: MapRange; inLink: MapRange | undefined;
}): MapRange | undefined {
  if (nextView === view && nextRange === range) return inLink;
  return nextRange === defaultRangeFor(nextView) ? undefined : nextRange;
}

/**
 * The first day whose records are all loaded. The map loads only the newest records of each kind, so when a kind was
 * cut off, the oldest day may be part-loaded and days before it are missing. Null when nothing was cut off.
 * Activity not yet sent loads first, however old it is, so for activity the cut is among what was sent.
 */
export function completeSince(records: { dateDay: string; state?: string }[], truncated: boolean): string | null {
  if (!truncated) return null;
  const sent = records.filter(record => record.state === 'sent');
  const days = (sent.length ? sent : records).map(record => record.dateDay).filter(Boolean).sort();
  return days.length ? addDays(days[0], 1) : null;
}

/** Fewer records than this in both periods together make a rate or a change too shaky to read. */
export const MIN_STABLE_RECORDS = 5;

/** Grid cell size: center to corner, in meters. A cell is about 350 m (3 blocks) across. */
export const CELL_RADIUS_M = 200;

const SQUARE_METERS_PER_SQUARE_MILE = 2_589_988;
const LAT0 = 37.77;
const LNG0 = -122.44;
const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LNG = Math.cos((LAT0 * Math.PI) / 180) * 111_320;

/** Flat meters around San Francisco. Close enough across 12 km for counting. */
export function toMeters(latitude: number, longitude: number): [number, number] {
  return [(longitude - LNG0) * M_PER_DEG_LNG, (latitude - LAT0) * M_PER_DEG_LAT];
}

export function fromMeters(x: number, y: number): { lat: number; lng: number } {
  return { lat: LAT0 + y / M_PER_DEG_LAT, lng: LNG0 + x / M_PER_DEG_LNG };
}

/** Axial key of the pointy-top hexagon that holds a point, such as "12,-4". */
export function cellKeyFor(latitude: number, longitude: number): string {
  const [x, y] = toMeters(latitude, longitude);
  const q = ((Math.sqrt(3) / 3) * x - y / 3) / CELL_RADIUS_M;
  const r = ((2 / 3) * y) / CELL_RADIUS_M;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(-q - r);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs + q + r);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return `${rq},${rr}`;
}

function cellCenterMeters(key: string): [number, number] {
  const [q, r] = key.split(',').map(Number);
  return [CELL_RADIUS_M * Math.sqrt(3) * (q + r / 2), CELL_RADIUS_M * 1.5 * r];
}

export function cellCenter(key: string): { lat: number; lng: number } {
  const [x, y] = cellCenterMeters(key);
  return fromMeters(x, y);
}

/** The cell's six corners, for drawing it on the map. */
export function cellCorners(key: string): { lat: number; lng: number }[] {
  const [cx, cy] = cellCenterMeters(key);
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 30);
    return fromMeters(cx + CELL_RADIUS_M * Math.cos(angle), cy + CELL_RADIUS_M * Math.sin(angle));
  });
}

/**
 * The cell with records nearest a tap, within `reachMeters`. Cells are small when the whole city is in view, so a
 * tap that lands just beside one still picks it.
 */
export function nearestCell(cells: { key: string; center: { lat: number; lng: number } }[], latitude: number, longitude: number, reachMeters: number): string | null {
  const [x, y] = toMeters(latitude, longitude);
  let best: string | null = null;
  let bestDistance = Math.max(reachMeters, CELL_RADIUS_M);
  for (const cell of cells) {
    const [cx, cy] = toMeters(cell.center.lat, cell.center.lng);
    const distance = Math.hypot(cx - x, cy - y);
    if (distance <= bestDistance) {
      best = cell.key;
      bestDistance = distance;
    }
  }
  return best;
}

/** Meters one screen pixel covers on a Google map at this zoom, in San Francisco. */
export const metersPerPixel = (zoom: number) => (156_543.034 * Math.cos((LAT0 * Math.PI) / 180)) / 2 ** zoom;

type PreparedNeighborhood = {
  name: string;
  rings: [number, number][][];
  box: { west: number; east: number; south: number; north: number };
  squareMiles: number;
};

function ringArea(ring: [number, number][]): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = toMeters(ring[i][1], ring[i][0]);
    const [xj, yj] = toMeters(ring[j][1], ring[j][0]);
    sum += (xj + xi) * (yj - yi);
  }
  return Math.abs(sum / 2);
}

export const NEIGHBORHOODS: PreparedNeighborhood[] = SF_NEIGHBORHOODS.map(shape => {
  const points = shape.rings.flat();
  return {
    name: shape.name,
    rings: shape.rings,
    box: {
      west: Math.min(...points.map(p => p[0])),
      east: Math.max(...points.map(p => p[0])),
      south: Math.min(...points.map(p => p[1])),
      north: Math.max(...points.map(p => p[1])),
    },
    squareMiles: shape.rings.reduce((total, ring) => total + ringArea(ring), 0) / SQUARE_METERS_PER_SQUARE_MILE,
  };
});

function inRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The Analysis Neighborhood a point falls in, or '' when it is off the map (the Bay, another county). */
export function neighborhoodFor(latitude: number, longitude: number): string {
  for (const n of NEIGHBORHOODS) {
    const { box } = n;
    if (longitude < box.west || longitude > box.east || latitude < box.south || latitude > box.north) continue;
    if (n.rings.some(ring => inRing(longitude, latitude, ring))) return n.name;
  }
  return '';
}

/** Days in a range, or null for all time. */
export function rangeDays(range: MapRange): number | null {
  return range === 'all' ? null : Number(range);
}

/** The window just before the range, as inclusive days. Null for all time, which has nothing before it. */
export function previousWindow(today: string, range: MapRange): { from: string; to: string } | null {
  const days = rangeDays(range);
  if (!days) return null;
  return { from: addDays(today, -(2 * days - 1)), to: addDays(today, -days) };
}

/**
 * Lower bounds of the five color classes for a cell count. Fixed per range so a color keeps its meaning.
 * Set from a year of public 311 cases about rodents and insects (DataSF vw6y-z8j6, "infestation_rodent_insect", 845 cases
 * to Dec 2026), because the app had no real records yet. Most cells hold one case, and 2 to 10 cells reach the two darkest
 * colors. `all` had no data to go by. Check them against real records once there are a few months of those.
 */
const CELL_BREAKS: Record<MapRange, number[]> = {
  '30': [1, 2, 3, 4, 6],
  '90': [1, 2, 3, 5, 8],
  '180': [1, 2, 4, 7, 12],
  '365': [1, 3, 6, 11, 20],
  all: [1, 4, 8, 16, 30],
};

export function cellBreaks(range: MapRange): number[] {
  return CELL_BREAKS[range];
}

/** Class 1 (fewest) to 5 (most), or 0 for no records. */
export function classFor(value: number, breaks: number[]): number {
  if (value <= 0) return 0;
  let cls = 0;
  for (let i = 0; i < breaks.length; i += 1) if (value >= breaks[i]) cls = i + 1;
  return cls;
}

export function breakLabels(breaks: number[]): string[] {
  return breaks.map((low, i) => {
    const next = breaks[i + 1];
    if (next === undefined) return `${low}+`;
    const high = next - 1;
    return high === low ? String(low) : `${low}–${high}`;
  });
}

/** Neighborhood rate breaks: the 20th, 40th, 60th and 80th percentile of the rates above zero. */
export function rateBreaks(rates: number[]): number[] {
  const sorted = rates.filter(rate => rate > 0).sort((a, b) => a - b);
  if (!sorted.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map(p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]);
}

/** Class 1 to 5 for a rate against `rateBreaks`, or 0 for none. */
export function rateClass(rate: number, breaks: number[]): number {
  if (rate <= 0) return 0;
  return 1 + breaks.filter(limit => rate > limit).length;
}

/** 1 much fewer, 2 fewer, 3 about the same, 4 more, 5 much more. Small numbers read as about the same. */
export function changeClass(now: number, before: number): number {
  if (now + before < MIN_STABLE_RECORDS) return 3;
  const change = (now - before) / Math.max(before, 1);
  if (change <= -0.5) return 1;
  if (change <= -0.15) return 2;
  if (change < 0.15) return 3;
  if (change < 0.5) return 4;
  return 5;
}

export function changeLabel(now: number, before: number): string {
  if (!before) return now ? 'New' : 'None';
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? 'No change' : `${pct > 0 ? '+' : ''}${pct}%`;
}

export type LevelCounts = { Low: number; Moderate: number; High: number };

export type AreaSummary = {
  /** Cell key or neighborhood name. */
  key: string;
  /** "Mission" for a neighborhood; "Near Mission St & 16th St" for a cell, from its most common cross street. */
  name: string;
  /** The neighborhood with most of the records. */
  neighborhood: string;
  now: number;
  before: number;
  levels: LevelCounts;
  /** Records each week, oldest first; the last is the week ending today. */
  weeks: number[];
  center: { lat: number; lng: number };
  /** Neighborhoods only. */
  squareMiles?: number;
  /** Records per square mile in the range. Neighborhoods only. */
  rate?: number;
};

const WEEKS = 12;

function weekIndex(today: string, day: string): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`);
  const weeksAgo = Math.floor(ms / (7 * 86_400_000));
  return WEEKS - 1 - weeksAgo;
}

const LEVELS = ['High', 'Moderate', 'Low'] as const;

/** The level a record counts under: the picked one, else the picked pest's own, else the worse of its rats and mosquitoes. */
function levelOf(record: MapRecord, pest: string, level: string): keyof LevelCounts | undefined {
  if (!('activityLevel' in record)) return undefined;
  const mosquitoes = record.kind === 'areas' ? record.mosquitoLevel : '';
  const found = level ? [level] : pest === 'Mosquitoes' ? [mosquitoes] : pest === 'Rats' ? [record.activityLevel] : [record.activityLevel, mosquitoes];
  return LEVELS.find(item => found.includes(item));
}

/**
 * Counts records by grid cell or neighborhood for the range and the window before it.
 * `records` should already match the pest, level and technician filters, for all dates.
 */
export function summarizeAreas(
  records: MapRecord[],
  options: { today: string; range: MapRange; by: 'grid' | 'neighborhoods'; pest?: string; level?: string },
): AreaSummary[] {
  const { today, range, by, pest = '', level = '' } = options;
  const days = rangeDays(range);
  const from = days ? addDays(today, -(days - 1)) : null;
  const before = previousWindow(today, range);
  const weeksFrom = addDays(today, -(WEEKS * 7 - 1));
  type Counts = Map<string, number>;
  const byKey = new Map<string, AreaSummary & { places: Counts; streets: Counts; placesBefore: Counts; streetsBefore: Counts }>();

  const entry = (key: string, center: { lat: number; lng: number }) => {
    let found = byKey.get(key);
    if (!found) {
      found = {
        key, name: key, neighborhood: '', now: 0, before: 0, levels: { Low: 0, Moderate: 0, High: 0 }, weeks: Array(WEEKS).fill(0), center,
        places: new Map(), streets: new Map(), placesBefore: new Map(), streetsBefore: new Map(),
      };
      byKey.set(key, found);
    }
    return found;
  };

  for (const record of records) {
    if (!hasValidCoordinates(record.latitude, record.longitude) || !record.dateDay) continue;
    const lat = record.latitude as number;
    const lng = record.longitude as number;
    const day = record.dateDay;
    const isNow = (!from || day >= from) && day <= today;
    const isBefore = Boolean(before && day >= before.from && day <= before.to);
    const inWeeks = day >= weeksFrom && day <= today;
    if (!isNow && !isBefore && !inWeeks) continue;
    const place = neighborhoodFor(lat, lng);
    let item;
    if (by === 'neighborhoods') {
      if (!place) continue;
      item = entry(place, { lat, lng });
    } else {
      const key = cellKeyFor(lat, lng);
      item = entry(key, cellCenter(key));
    }
    if (isNow) {
      item.now += 1;
      const found = levelOf(record, pest, level);
      if (found) item.levels[found] += 1;
    }
    // The name comes from this period. One with records only in the period before is named by those.
    const [places, streets] = isNow ? [item.places, item.streets] : isBefore ? [item.placesBefore, item.streetsBefore] : [];
    if (places && place) places.set(place, (places.get(place) ?? 0) + 1);
    const street = 'crossStreet' in record ? record.crossStreet.trim() : '';
    if (streets && street) streets.set(street, (streets.get(street) ?? 0) + 1);
    if (isBefore) item.before += 1;
    if (inWeeks) item.weeks[weekIndex(today, day)] += 1;
  }

  const results: AreaSummary[] = [];
  const most = (counts: Map<string, number>) => [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '';
  for (const { places, streets, placesBefore, streetsBefore, ...item } of byKey.values()) {
    if (!item.now && !item.before) continue;
    item.neighborhood = by === 'neighborhoods' ? item.key : most(item.now ? places : placesBefore);
    if (by === 'neighborhoods') {
      const shape = NEIGHBORHOODS.find(n => n.name === item.key);
      item.squareMiles = shape?.squareMiles ?? 0;
      item.rate = item.squareMiles ? item.now / item.squareMiles : 0;
      item.center = shape ? { lat: (shape.box.south + shape.box.north) / 2, lng: (shape.box.west + shape.box.east) / 2 } : item.center;
    } else {
      const street = most(item.now ? streets : streetsBefore);
      item.name = street ? `Near ${street}` : item.neighborhood ? `Part of ${item.neighborhood}` : 'Grid cell';
    }
    results.push(item);
  }
  return results.sort((a, b) => (b.rate ?? b.now) - (a.rate ?? a.now) || b.now - a.now || a.key.localeCompare(b.key));
}

/** Cells at the top two color classes for the range, busiest first. */
export function busyCells(summaries: AreaSummary[], range: MapRange): AreaSummary[] {
  const threshold = cellBreaks(range)[3];
  return summaries.filter(s => s.now >= threshold).sort((a, b) => b.now - a.now || a.key.localeCompare(b.key));
}
