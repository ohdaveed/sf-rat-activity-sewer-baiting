import { hasValidCoordinates } from './map-filters';
import { pestsShown, pinPest, type PinPest } from './map-pins';
import type { MapLayer, MapRecord } from './activity-map.types';

export type MapBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

export type GpsStack = {
  id: string;
  key: string;
  latitude: number;
  longitude: number;
  items: MapRecord[];
};

export type MapRenderNode = (
  | {
      type: 'single';
      id: string;
      latitude: number;
      longitude: number;
      item: MapRecord;
      /** The pest this pin pictures. A report with rats and cockroaches has a pin for each. */
      pest: PinPest | null;
      /** Everything at this spot, for the list that opens. */
      stack: GpsStack;
    }
  | {
      type: 'stack';
      id: string;
      latitude: number;
      longitude: number;
      count: number;
      /** The pest this pin pictures and counts. Null is everything else. */
      pest: PinPest | null;
      /** What the number counts. */
      items: MapRecord[];
      /** Everything at this spot, for the list that opens. */
      stack: GpsStack;
    }
  | {
      type: 'cluster';
      id: string;
      latitude: number;
      longitude: number;
      count: number;
      /** The pest this pin pictures and counts. Null is everything else. */
      pest: PinPest | null;
      stackCount: number;
      /** The middle of its own reports. A badge is drawn somewhere else, on the marker it would cover. */
      center: { latitude: number; longitude: number };
      bounds: MapBounds;
      items: MapRecord[];
    }
) & {
  /** A pest icon drawn on the corner of the marker at the same spot, because it would cover it. */
  badge?: boolean;
};

const LAYER_ORDER: Record<MapLayer, number> = {
  complaints: 0,
  areas: 1,
  requests: 2,
  pestec: 3,
};

/** Coordinate key rounded to 5 decimals (~1.1 m) to group records sharing exact GPS pins. */
export function coordinateKey(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}

function compareRecords(a: MapRecord, b: MapRecord): number {
  if (a.dateDay !== b.dateDay) return b.dateDay.localeCompare(a.dateDay);
  if (a.kind !== b.kind) return LAYER_ORDER[a.kind] - LAYER_ORDER[b.kind];
  return a.id.localeCompare(b.id);
}

/** Groups mapped records that share the same GPS coordinates into deterministic stacks. */
export function groupBySharedGps(records: MapRecord[]): GpsStack[] {
  const byKey = new Map<string, GpsStack>();
  for (const item of records) {
    if (!hasValidCoordinates(item.latitude, item.longitude)) continue;
    const lat = item.latitude as number;
    const lng = item.longitude as number;
    const key = coordinateKey(lat, lng);
    const existing = byKey.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      byKey.set(key, { id: `stack:${key}`, key, latitude: lat, longitude: lng, items: [item] });
    }
  }
  const stacks = [...byKey.values()];
  for (const stack of stacks) {
    stack.items.sort(compareRecords);
  }
  return stacks;
}

/** Web Mercator projection to pixel coordinates at a given Google Maps zoom level. */
function projectToPixels(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function inPaddedBounds(lat: number, lng: number, bounds: MapBounds, padRatio = 0.15): boolean {
  const latPad = Math.max(0.002, (bounds.north - bounds.south) * padRatio);
  const lngSpan = bounds.east >= bounds.west ? bounds.east - bounds.west : 360 - bounds.west + bounds.east;
  const lngPad = Math.max(0.002, lngSpan * padRatio);
  if (lat < bounds.south - latPad || lat > bounds.north + latPad) return false;
  if (bounds.east >= bounds.west) {
    return lng >= bounds.west - lngPad && lng <= bounds.east + lngPad;
  }
  return lng >= bounds.west - lngPad || lng <= bounds.east + lngPad;
}

/** The records at one spot that one pin stands for. */
type Part = { stack: GpsStack; items: MapRecord[] };

/** Splits out one pest, or with null, what has no pest picture of its own. A report with rats and cockroaches is in both. */
function partsFor(stacks: GpsStack[], pest: PinPest | null): Part[] {
  return stacks
    .map(stack => ({ stack, items: stack.items.filter(item => (pest ? pestsShown(item).includes(pest) : !pinPest(item))) }))
    .filter(part => part.items.length > 0);
}

/** Room for two icons side by side. */
const ICON_GAP_PX = 48;

type Point = { x: number; y: number };
const isNear = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < ICON_GAP_PX - 0.5;

/** Groups one pest's reports by distance on screen. A grid would leave close icons apart, and overlapping, across a grid line. */
function groupByDistance(parts: Part[], zoom: number): Part[][] {
  const groups: Array<{ at: Point; parts: Part[] }> = [];
  for (const part of parts) {
    const at = projectToPixels(part.stack.latitude, part.stack.longitude, zoom);
    const near = groups.find(group => isNear(group.at, at));
    if (near) near.parts.push(part);
    else groups.push({ at, parts: [part] });
  }
  return groups.map(group => group.parts);
}

/** Marker centers closer than this overlap: a pest icon's radius plus a count circle's. */
const OVERLAP_PX = 36;
/** Badges closer than this cover each other: a badge's width. */
const BADGE_PX = 26;
/** From this zoom, every spot has its own marker. */
const CLOSE_ZOOM = 16;

type PestGroup = { pest: PinPest; parts: Part[] };

/** The average position of the reports a marker counts. */
function centerOf(parts: Part[]): { latitude: number; longitude: number } {
  const total = parts.reduce((sum, part) => sum + part.items.length, 0);
  const mean = (key: 'latitude' | 'longitude') => parts.reduce((sum, part) => sum + part.stack[key] * part.items.length, 0) / total;
  return { latitude: mean('latitude'), longitude: mean('longitude') };
}

/**
 * A pest icon stays where its reports are. One that would cover another marker becomes a badge on that marker instead.
 * Moving it aside would put it miles away with the whole city in view, even in the Bay.
 */
function placePests(groups: PestGroup[], others: MapRenderNode[], zoom: number, reach: number, id: (group: PestGroup) => string): MapRenderNode[] {
  const pixels = (place: { latitude: number; longitude: number }) => projectToPixels(place.latitude, place.longitude, zoom);
  const nearest = <T extends { latitude: number; longitude: number }>(places: T[], parts: Part[]): T | undefined => {
    const at = pixels(centerOf(parts));
    return places
      .map(place => ({ place, px: Math.hypot(pixels(place).x - at.x, pixels(place).y - at.y) }))
      .filter(entry => entry.px < reach)
      .sort((a, b) => a.px - b.px)[0]?.place;
  };

  const badges: Array<PestGroup & { on: MapRenderNode }> = [];
  const addBadge = (on: MapRenderNode, group: PestGroup) => {
    // Two markers can sit almost on top of each other, so their badges would too.
    const same = badges.find(badge => badge.pest === group.pest
      && Math.hypot(pixels(badge.on).x - pixels(on).x, pixels(badge.on).y - pixels(on).y) < Math.min(BADGE_PX, reach));
    if (same) same.parts.push(...group.parts);
    else badges.push({ pest: group.pest, parts: [...group.parts], on });
  };
  const alone: PestGroup[] = [];
  for (const group of groups) {
    const on = nearest(others, group.parts);
    if (on) {
      addBadge(on, group);
      continue;
    }
    const same = nearest(alone.filter(item => item.pest === group.pest).map(item => ({ ...centerOf(item.parts), item })), group.parts);
    if (same) same.item.parts.push(...group.parts);
    else alone.push({ pest: group.pest, parts: [...group.parts] });
  }

  const nodes: MapRenderNode[] = [];
  for (const group of alone) {
    const on = nearest(nodes.filter(node => node.pest !== group.pest), group.parts);
    if (on) addBadge(on, group);
    else nodes.push(groupToNode(group.parts, group.pest, id(group)));
  }
  return [
    ...nodes,
    ...badges.map(badge => ({ ...groupToNode(badge.parts, badge.pest, id(badge)), latitude: badge.on.latitude, longitude: badge.on.longitude, badge: true })),
  ];
}

function partToNode({ stack, items }: Part, pest: PinPest | null): MapRenderNode {
  const { latitude, longitude } = stack;
  const suffix = pest ? `:${pest}` : '';
  return items.length === 1
    ? { type: 'single', id: `${items[0].kind}:${items[0].id}${suffix}`, latitude, longitude, item: items[0], pest, stack }
    : { type: 'stack', id: `${stack.id}${suffix}`, latitude, longitude, count: items.length, pest, items, stack };
}

/**
 * Spatial grid clusterer for smooth rendering of 1,200+ markers with zero dependencies.
 * At zoom >= 16, every shared-GPS stack renders directly; at lower zooms, nearby stacks
 * within `cellSizePx` merge into a cluster bubble. Mosquitoes and cockroaches
 * always keep their own pins, with a number, so their activity can be seen from any zoom.
 */
export function clusterStacks(
  stacks: GpsStack[],
  zoom: number,
  bounds: MapBounds | null,
  cellSizePx = 64,
): MapRenderNode[] {
  const visible = bounds ? stacks.filter(stack => inPaddedBounds(stack.latitude, stack.longitude, bounds)) : stacks;
  const pests = ['Mosquitoes', 'Cockroaches'] as const;
  const pestId = ({ pest, parts }: PestGroup) => `cluster:${zoom}:${parts[0].stack.key}:${pest}`;
  if (zoom >= CLOSE_ZOOM) {
    // Close up, only pins on the very same spot share a marker.
    const others = partsFor(visible, null).map(part => partToNode(part, null));
    return [...others, ...placePests(pests.flatMap(pest => partsFor(visible, pest).map(part => ({ pest, parts: [part] }))), others, zoom, 2, pestId)];
  }

  const buckets = new Map<string, Part[]>();
  for (const part of partsFor(visible, null)) {
    const px = projectToPixels(part.stack.latitude, part.stack.longitude, zoom);
    const cellKey = `${Math.floor(px.x / cellSizePx)}:${Math.floor(px.y / cellSizePx)}`;
    const bucket = buckets.get(cellKey);
    if (bucket) {
      bucket.push(part);
    } else {
      buckets.set(cellKey, [part]);
    }
  }
  const others = [...buckets].map(([key, group]) => groupToNode(group, null, `cluster:${zoom}:${key}`));

  // Pest groups use every report, so a number doesn't change while the map is moved.
  const onScreen = new Set(visible);
  const pestGroups = pests.flatMap(pest =>
    groupByDistance(partsFor(stacks, pest), zoom)
      .filter(group => group.some(part => onScreen.has(part.stack)))
      .map(parts => ({ pest, parts })));
  return [...others, ...placePests(pestGroups, others, zoom, OVERLAP_PX, pestId)];
}

/** True when zooming in won't split a cluster, so tapping it should list its reports instead. */
export function opensAsList({ bounds }: { bounds: MapBounds }, zoom: number): boolean {
  return zoom >= CLOSE_ZOOM
    || (Math.abs(bounds.north - bounds.south) < 0.00002 && Math.abs(bounds.east - bounds.west) < 0.00002);
}

/** What tapping a cluster lists, at the place its reports are. Directions and "Request baiting here" start from there. */
export function listOf({ id, center, items }: Extract<MapRenderNode, { type: 'cluster' }>): GpsStack {
  return { id, key: coordinateKey(center.latitude, center.longitude), ...center, items };
}

function groupToNode(group: Part[], pest: PinPest | null, id: string): MapRenderNode {
  if (group.length === 1) return partToNode(group[0], pest);

  let totalCount = 0;
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  const items: MapRecord[] = [];

  for (const { stack, items: counted } of group) {
    totalCount += counted.length;
    if (stack.latitude > north) north = stack.latitude;
    if (stack.latitude < south) south = stack.latitude;
    if (stack.longitude > east) east = stack.longitude;
    if (stack.longitude < west) west = stack.longitude;
    items.push(...counted);
  }

  const center = centerOf(group);
  return {
    type: 'cluster',
    id,
    ...center,
    center,
    count: totalCount,
    pest,
    stackCount: group.length,
    bounds: { north, south, east, west },
    items,
  };
}
