// Finds the San Francisco parcel (block/lot) at a point from the city planning map service.

type ParcelFeature = {
  attributes?: { mapblklot?: string; block_num?: string; lot_num?: string };
  geometry?: { rings?: number[][][] };
};
type ParcelResponse = { features?: ParcelFeature[] };

function containsPoint(rings: number[][][], x: number, y: number) {
  let inside = false;
  for (const ring of rings) {
    let ringInside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] ?? [];
      const [xj, yj] = ring[j] ?? [];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ringInside = !ringInside;
    }
    if (ringInside) inside = !inside;
  }
  return inside;
}

function distanceToParcel(rings: number[][][], x: number, y: number) {
  let minimum = Number.POSITIVE_INFINITY;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j] ?? [];
      const [bx, by] = ring[i] ?? [];
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const projection = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
      const offsetX = x - (ax + projection * dx);
      const offsetY = y - (ay + projection * dy);
      minimum = Math.min(minimum, offsetX * offsetX + offsetY * offsetY);
    }
  }
  return minimum;
}

export async function readJson<T>(url: URL): Promise<T | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

/** Block and lot as "0811/001", or an empty string when no parcel is found. */
export async function findBlockLot(latitude: number, longitude: number): Promise<string> {
  // A small city GIS envelope is used because this parcel service does not return
  // features for point-only queries. The matching parcel is then chosen by polygon containment.
  const parcelUrl = new URL('https://sfplanninggis.org/arcgiswa/rest/services/PlanningData/MapServer/23/query');
  parcelUrl.search = new URLSearchParams({
    geometry: JSON.stringify({ xmin: longitude - 0.0001, ymin: latitude - 0.0001, xmax: longitude + 0.0001, ymax: latitude + 0.0001, spatialReference: { wkid: 4326 } }),
    geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects',
    outFields: 'mapblklot,block_num,lot_num', returnGeometry: 'true', f: 'json',
  }).toString();

  // The service occasionally drops a request, so try once more before giving up.
  const parcelData = await readJson<ParcelResponse>(parcelUrl) ?? await readJson<ParcelResponse>(parcelUrl);
  const features = parcelData?.features ?? [];
  const parcel = features.find(feature => feature.geometry?.rings && containsPoint(feature.geometry.rings, longitude, latitude))
    ?? features.reduce<ParcelFeature | undefined>((closest, feature) => {
      if (!feature.geometry?.rings) return closest;
      if (!closest?.geometry?.rings) return feature;
      return distanceToParcel(feature.geometry.rings, longitude, latitude) < distanceToParcel(closest.geometry.rings, longitude, latitude) ? feature : closest;
    }, undefined);
  const attributes = parcel?.attributes;
  return attributes?.block_num && attributes.lot_num
    ? `${attributes.block_num}/${attributes.lot_num}`
    : attributes?.mapblklot ?? '';
}
