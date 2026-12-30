/** Stable, conservative identities for physical treatment points. Never merge on proximity alone. */
export type SiteEvidence = {
  type: string; description: string; externalId?: string | null;
  latitude?: number | null; longitude?: number | null; accuracy?: number | null;
  locationRecordId?: string | null;
};
export type SiteCandidate = {
  siteReference: string; siteType: string; addressOrDescription: string;
  externalStructureId?: string; latitude: number; longitude: number;
  gpsAccuracyM?: number; locationRecord?: string[];
};
export type SiteRow = {
  id: string; siteReference?: string | null; siteType?: string | null;
  addressOrDescription?: string | null; externalStructureId?: string | null;
  latitude?: number | null; longitude?: number | null; identityStatus?: string | null;
};

const physical = new Set(['Catch basin', 'Sewer manhole', 'Burrow', 'PG&E vault', 'Tire', 'Container', 'Other standing water']);
const norm = (s?: string | null) => (s ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const singleCorner = /^(?:NE|NW|SE|SW|northeast|northwest|southeast|southwest) corner$/i;
const pointSuffix = /(?:,\s*|\s+-\s+)(?:point\s+[1-9]\d*|(?:NE|NW|SE|SW|northeast|northwest|southeast|southwest) corner)$/i;
const ignored = (s: string) => /^test\b|please ignore/i.test(s.trim());
const idValue = (s?: string | null) => {
  const v = norm(s);
  return v && !/^(?:n\/?a|none|unknown|not known|not available|not recorded|pending|tbd|0|-+)$/i.test(v) ? v : '';
};
const validPoint = (lat?: number | null, lng?: number | null): lat is number =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
  && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const rounded = (x: number) => x.toFixed(6);

/** Address and an explicitly recorded single point, or an identifier, are required. */
export function siteCandidate(data: SiteEvidence): SiteCandidate | undefined {
  const description = data.description.trim();
  const externalId = idValue(data.externalId);
  if (!physical.has(data.type) || !description || ignored(description) || !validPoint(data.latitude, data.longitude)
      || (data.accuracy != null && (!Number.isFinite(data.accuracy) || data.accuracy < 0 || data.accuracy > 20))
      || (!externalId && !pointSuffix.test(description))) return undefined;
  const latitude = Number(rounded(data.latitude));
  const longitude = Number(rounded(data.longitude!));
  // The identity is losslessly encoded; a different address, corner, type or pin never silently merges.
  const key = externalId ? ['id', externalId] : ['pin', rounded(latitude), rounded(longitude), norm(description)];
  return {
    siteReference: 'TS:' + JSON.stringify([data.type, ...key]),
    siteType: data.type,
    addressOrDescription: description,
    ...(externalId ? { externalStructureId: data.externalId!.trim() } : {}),
    latitude, longitude,
    ...(data.accuracy != null ? { gpsAccuracyM: data.accuracy } : {}),
    ...(data.locationRecordId ? { locationRecord: [data.locationRecordId] } : {}),
  };
}

export function activitySiteCandidate(data: {
  location?: string | null; treatmentPoint?: string | null; standingWaterSource?: string | null;
  exactSpot?: string | null; latitude?: number | null; longitude?: number | null;
  gpsAccuracyM?: number | null; noActivityObserved?: boolean | null; locationRecordId?: string | null;
}): SiteCandidate | undefined {
  const point = data.treatmentPoint?.trim() ?? '';
  const water = data.standingWaterSource?.trim() ?? '';
  // A multi-source answer or disagreement cannot be represented by one site.
  if (data.noActivityObserved || (point && point !== 'None' && water && point !== water)) return undefined;
  const type = point && point !== 'None' ? point : water;
  const spot = data.exactSpot?.trim() ?? '';
  if (!singleCorner.test(spot) || !data.location?.trim()) return undefined;
  return siteCandidate({ type, description: data.location.trim() + ', ' + spot, latitude: data.latitude, longitude: data.longitude,
    accuracy: data.gpsAccuracyM, locationRecordId: data.locationRecordId });
}

export function contractorSiteCandidate(data: {
  location: string; structureType?: string | null; structureId?: string | null;
  latitude?: number | null; longitude?: number | null; gpsAccuracyM?: number | null;
}): SiteCandidate | undefined {
  return siteCandidate({ type: data.structureType ?? '', description: data.location, externalId: data.structureId,
    latitude: data.latitude, longitude: data.longitude, accuracy: data.gpsAccuracyM });
}

/** Conservative distance for flagging possible duplicate points; not a matching key. */
export function siteDistance(a: { latitude?: number | null; longitude?: number | null }, b: { latitude?: number | null; longitude?: number | null }): number {
  if (!validPoint(a.latitude, a.longitude) || !validPoint(b.latitude, b.longitude)) return Infinity;
  const dy = (a.latitude - b.latitude) * 111320;
  const dx = (a.longitude! - b.longitude!) * 111320 * Math.cos((a.latitude + b.latitude) * Math.PI / 360);
  return Math.hypot(dx, dy);
}

export const REVIEW_DISTANCE_M = 20;
export function sameSiteEvidence(a: SiteCandidate, b: SiteRow): boolean {
  if (a.siteType !== b.siteType) return false;
  if (a.externalStructureId && idValue(a.externalStructureId) === idValue(b.externalStructureId)) return siteDistance(a, b) <= REVIEW_DISTANCE_M;
  return a.siteReference === b.siteReference && siteDistance(a, b) <= REVIEW_DISTANCE_M;
}
export function possibleSiteDuplicate(a: SiteCandidate, b: SiteRow): boolean {
  if (a.siteType !== b.siteType) return false;
  const left = idValue(a.externalStructureId), right = idValue(b.externalStructureId);
  if (left && right) return left === right; // Different explicit IDs are distinct; a repeated ID at a distant point needs review.
  return siteDistance(a, b) <= REVIEW_DISTANCE_M;
}
export function chooseSite(a: SiteCandidate, rows: SiteRow[]): { id?: string; review: boolean } {
  const exact = rows.filter(b => sameSiteEvidence(a, b));
  const nearby = rows.filter(b => !sameSiteEvidence(a, b) && possibleSiteDuplicate(a, b));
  if (exact.length === 1 && exact[0]!.identityStatus !== 'Retired' && !nearby.length) return { id: exact[0]!.id, review: false };
  return { review: exact.length > 0 || nearby.length > 0 };
}
