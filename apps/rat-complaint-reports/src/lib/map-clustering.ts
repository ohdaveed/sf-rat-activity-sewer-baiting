import { hasValidCoordinates } from './map-filters';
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
      stack: GpsStack;
    }
  | {
      type: 'stack';
      id: string;
      latitude: number;
      longitude: number;
      count: number;
      stack: GpsStack;
    }
  | {
      type: 'cluster';
      id: string;
      latitude: number;
      longitude: number;
      count: number;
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

function stackToNode(stack: GpsStack): MapRenderNode {
  if (stack.items.length === 1) {
    return {
      type: 'single',
      id: `${stack.items[0].kind}:${stack.items[0].id}`,
      latitude: stack.latitude,
      longitude: stack.longitude,
      item: stack.items[0],
      stack,
    };
  }
  return {
    type: 'stack',
    id: stack.id,
    latitude: stack.latitude,
    longitude: stack.longitude,
    count: stack.items.length,
    stack,
  };
}

/**
 * Spatial grid clusterer for smooth rendering of 1,200+ markers with zero dependencies.
 * At zoom >= 16, every shared-GPS stack renders directly; at lower zooms, nearby stacks
 * within `cellSizePx` merge into a cluster bubble.
 */
export function clusterStacks(
  stacks: GpsStack[],
  zoom: number,
  bounds: MapBounds | null,
  cellSizePx = 64,
): MapRenderNode[] {
  const visible = bounds ? stacks.filter(stack => inPaddedBounds(stack.latitude, stack.longitude, bounds)) : stacks;
  if (zoom >= 16 || visible.length <= 1) {
    return visible.map(stackToNode);
  }

  const buckets = new Map<string, GpsStack[]>();
  for (const stack of visible) {
    const px = projectToPixels(stack.latitude, stack.longitude, zoom);
    const cellKey = `${Math.floor(px.x / cellSizePx)}:${Math.floor(px.y / cellSizePx)}`;
    const bucket = buckets.get(cellKey);
    if (bucket) {
      bucket.push(stack);
    } else {
      buckets.set(cellKey, [stack]);
    }
  }

  const nodes: MapRenderNode[] = [];
  for (const [cellKey, group] of buckets.entries()) {
    if (group.length === 1) {
      nodes.push(stackToNode(group[0]));
      continue;
    }

    let latSum = 0;
    let lngSum = 0;
    let totalCount = 0;
    let north = -90;
    let south = 90;
    let east = -180;
    let west = 180;
    const items: MapRecord[] = [];

    for (const stack of group) {
      const weight = stack.items.length;
      latSum += stack.latitude * weight;
      lngSum += stack.longitude * weight;
      totalCount += weight;
      if (stack.latitude > north) north = stack.latitude;
      if (stack.latitude < south) south = stack.latitude;
      if (stack.longitude > east) east = stack.longitude;
      if (stack.longitude < west) west = stack.longitude;
      items.push(...stack.items);
    }

    nodes.push({
      type: 'cluster',
      id: `cluster:${zoom}:${cellKey}`,
      latitude: latSum / totalCount,
      longitude: lngSum / totalCount,
      count: totalCount,
      stackCount: group.length,
      bounds: { north, south, east, west },
      items,
    });
  }

  return nodes;
}
