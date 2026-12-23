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

export type MapRenderNode =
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
      bounds: MapBounds;
      items: MapRecord[];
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

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

/** Moves a pest icon beside whatever it would cover, within `reach` pixels. Everything else stays where it is. */
function placePestNodes(pestNodes: MapRenderNode[], others: MapRenderNode[], zoom: number, reach: number): MapRenderNode[] {
  const taken = others.map(node => projectToPixels(node.latitude, node.longitude, zoom));
  const degreesPerPx = 360 / (256 * Math.pow(2, zoom));
  const room = (spot: Point) => Math.min(...taken.map(point => Math.hypot(point.x - spot.x, point.y - spot.y)));
  return pestNodes.map(node => {
    const at = projectToPixels(node.latitude, node.longitude, zoom);
    const blocker = taken.find(point => Math.hypot(point.x - at.x, point.y - at.y) < reach);
    let spot = at;
    if (blocker) {
      const spots = AROUND.map(([x, y]) => ({ x: blocker.x + x * ICON_GAP_PX, y: blocker.y + y * ICON_GAP_PX }));
      // When it's crowded all round, the spot with the most room.
      spot = spots.find(option => room(option) >= ICON_GAP_PX - 0.5) ?? spots.reduce((best, option) => (room(option) > room(best) ? option : best));
    }
    taken.push(spot);
    return {
      ...node,
      longitude: node.longitude + (spot.x - at.x) * degreesPerPx,
      latitude: node.latitude - (spot.y - at.y) * degreesPerPx * Math.cos((node.latitude * Math.PI) / 180),
    };
  });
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
  if (zoom >= 16) {
    // Close up, pins stay where the reports are. Only pins on the very same spot move apart.
    const others = partsFor(visible, null).map(part => partToNode(part, null));
    return [...others, ...placePestNodes(pests.flatMap(pest => partsFor(visible, pest).map(part => partToNode(part, pest))), others, zoom, 2)];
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
  const pestNodes = pests.flatMap(pest =>
    groupByDistance(partsFor(stacks, pest), zoom)
      .filter(group => group.some(part => onScreen.has(part.stack)))
      .map(group => groupToNode(group, pest, `cluster:${zoom}:${group[0].stack.key}:${pest}`)));
  return [...others, ...placePestNodes(pestNodes, others, zoom, ICON_GAP_PX - 0.5)];
}

function groupToNode(group: Part[], pest: PinPest | null, id: string): MapRenderNode {
  if (group.length === 1) return partToNode(group[0], pest);

  let latSum = 0;
  let lngSum = 0;
  let totalCount = 0;
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  const items: MapRecord[] = [];

  for (const { stack, items: counted } of group) {
    const weight = counted.length;
    latSum += stack.latitude * weight;
    lngSum += stack.longitude * weight;
    totalCount += weight;
    if (stack.latitude > north) north = stack.latitude;
    if (stack.latitude < south) south = stack.latitude;
    if (stack.longitude > east) east = stack.longitude;
    if (stack.longitude < west) west = stack.longitude;
    items.push(...counted);
  }

  return {
    type: 'cluster',
    id,
    latitude: latSum / totalCount,
    longitude: lngSum / totalCount,
    count: totalCount,
    pest,
    stackCount: group.length,
    bounds: { north, south, east, west },
    items,
  };
}
