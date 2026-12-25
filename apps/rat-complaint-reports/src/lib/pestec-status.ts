// When a baiting request is finished. Same file in both apps: the Pestec form and the CSV import must agree.

/** `formLocation` is the address on the point's card when Pestec opens the form, with the exact spot. */
export type RequestedPoint = { structureType: string; location: string; formLocation?: string };
export type ReportedVisit = { visitType: string; locations: ReadonlyArray<{ structureType: string; location: string; treated: string }> };

const addressKey = (location: string) => location.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const pointKey = (point: RequestedPoint) => `${point.structureType}|${addressKey(point.location)}`;
const cardKey = (point: RequestedPoint) => pointKey({ ...point, location: point.formLocation ?? point.location });

/** Which requested point a reported row names, as Pestec's form wrote it or without the exact spot. Nothing when no point, or more than one, has that address. */
export function pointNamer(points: readonly RequestedPoint[]): (row: RequestedPoint) => string | undefined {
  const cards = new Set(points.map(cardKey));
  const withoutSpot = new Map<string, Set<string>>();
  for (const point of points) withoutSpot.set(pointKey(point), (withoutSpot.get(pointKey(point)) ?? new Set()).add(cardKey(point)));
  return row => {
    const key = pointKey(row);
    const named = [...(withoutSpot.get(key) ?? [])];
    return cards.has(key) ? key : named.length === 1 ? named[0] : undefined;
  };
}

const withoutGps = (value: string) => value
  .replace(/\s*GPS\s*[:=]?\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?/gi, '')
  .replace(/\s*-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+/g, '')
  .replace(/[\s,–—-]+$/, '')
  .trim();

/** The address already on a card when Pestec opens the form. A report they didn't retype comes back with this text. */
export function formLocation(place: { location: string; exactSpot?: string | null }, request: { location: string; crossStreet?: string | null; zipCode?: string | null }): string {
  const savedAddress = withoutGps(place.location);
  const hasStreetAddress = /^\s*\d{1,6}\s+\S/.test(savedAddress) || /\b(?:street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|way|place|pl|court|ct)\b/i.test(savedAddress);
  const address = hasStreetAddress ? savedAddress : [request.location, request.crossStreet ? `near ${request.crossStreet}` : '', request.zipCode].filter(Boolean).join(', ');
  const exactSpot = withoutGps(place.exactSpot ?? '');
  return [address, exactSpot && !address.toLowerCase().includes(exactSpot.toLowerCase()) ? exactSpot : ''].filter(Boolean).join(' — ').slice(0, 300);
}

function tally(keys: readonly string[]) {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

/** The highest count of each key in any one visit, so going back to the same point doesn't count twice. */
function mostInOneVisit(visits: ReadonlyArray<readonly string[]>) {
  const most = new Map<string, number>();
  for (const keys of visits) {
    for (const [key, count] of tally(keys)) most.set(key, Math.max(most.get(key) ?? 0, count));
  }
  return most;
}

/**
 * Counts the requested points Pestec hasn't reported yet. Points match on type and address, never on GPS,
 * because Pestec can replace the GPS from their phone. What's left matches on type alone, in case the
 * address was retyped.
 */
export function pointsNotReported(points: readonly RequestedPoint[], visits: ReadonlyArray<readonly RequestedPoint[]>): number {
  const asked = tally(points.map(cardKey));
  const nameOf = pointNamer(points);
  const reported = mostInOneVisit(visits.map(rows => rows.flatMap(row => nameOf(row) ?? [])));
  const missingByType = new Map<string, number>();
  for (const [key, count] of asked) {
    const missing = count - Math.min(count, reported.get(key) ?? 0);
    const type = key.slice(0, key.indexOf('|'));
    if (missing) missingByType.set(type, (missingByType.get(type) ?? 0) + missing);
  }
  const spare = mostInOneVisit(visits.map(rows => {
    const left = new Map(asked);
    return rows.flatMap(row => {
      const key = nameOf(row);
      const open = key ? left.get(key) ?? 0 : 0;
      if (!key || !open) return [row.structureType];
      left.set(key, open - 1);
      return [];
    });
  }));
  let missing = 0;
  for (const [type, count] of missingByType) missing += Math.max(0, count - (spare.get(type) ?? 0));
  return missing;
}

/**
 * Worked out from every saved report, so correcting a report can reopen a request.
 * Treated: every point is reported and at least one was baited. Could not treat: every point is
 * reported and none was baited. Responded: Pestec has reported, but points are still waiting.
 */
export function pestecStatusFor(input: { current: string | null | undefined; points: readonly RequestedPoint[]; visits: readonly ReportedVisit[] }): string {
  if (input.current === 'Closed') return 'Closed';
  if (!input.visits.length) return input.current || 'Awaiting Pestec';
  // On an inspection-only visit nobody tried to bait, so "Not baited" there isn't an answer.
  const answered = input.visits.map(visit => visit.locations.filter(row => row.treated === 'Baited' || visit.visitType !== 'Inspection only'));
  const rows = answered.flat();
  if (!rows.length || pointsNotReported(input.points, answered) > 0) return 'Responded';
  return rows.some(row => row.treated === 'Baited') ? 'Treated' : 'Could not treat';
}
