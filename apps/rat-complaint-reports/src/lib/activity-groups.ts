import { encodeCatchBasinNotes, haversineFeet, normalizePestsWithCatchBasin, parseCatchBasinNotes } from './baiting-logic';
import type { BaitingPest } from './baiting.types';
import { highestSignLevel, pickSignLevels, SIGN_LEVELS, type SignLevel, type SignLevelMap } from './sign-levels';

/** Activity this close together counts as the same location. */
export const SAME_LOCATION_FEET = 500;
export const SAME_LOCATION_METERS = SAME_LOCATION_FEET * 0.3048;

/** sent: went to Pestec. in_request: on a request that hasn't been sent. unsent: on no request. */
export type ActivityState = 'unsent' | 'in_request' | 'sent';

export type ReviewPhoto = { url: string; filename: string };

/** One logged pin, as the supervisor reviews it. */
export type ReviewSpot = {
  id: string;
  groupKey: string;
  loggedAt: string;
  dateObserved: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  signs: string[];
  signLevels: SignLevelMap;
  activityLevel: string;
  pests: string[];
  otherActivity: string;
  foodAndGarbageSources: string;
  harborageSitesObserved: string;
  treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null;
  details: string;
  photos: ReviewPhoto[];
  technicianName: string;
  complaintIds: string[];
  complaintNumbers: string[];
  state: ActivityState;
  requestId: string;
  requestNumber: string;
};

export type ReviewGroup = {
  key: string;
  loggedAt: string;
  technicianName: string;
  complaintNumbers: string[];
  spots: ReviewSpot[];
  level: SignLevel | null;
};

type Pinned = { id: string; latitude: number | null; longitude: number | null };

export function activityState(input: { sentRequests: number; openRequestId: string }): ActivityState {
  if (input.sentRequests > 0) return 'sent';
  return input.openRequestId ? 'in_request' : 'unsent';
}

/**
 * Whether a record is rodent activity. A pin logged on its own counts. Records from before groups existed
 * need a sign or a pest, because "no activity" wasn't stored on them.
 */
export function isRodentActivity(input: { noActivityObserved: boolean; groupKey: string; signs: readonly string[]; pests: readonly string[] }) {
  if (input.noActivityObserved) return false;
  return Boolean(input.groupKey) || input.signs.length > 0 || input.pests.length > 0;
}

export function highestLevel(levels: readonly string[]): SignLevel | null {
  return [...SIGN_LEVELS].reverse().find(level => levels.includes(level)) ?? null;
}

/** Pins sent together become one group, newest group first. Older records without a group stand alone. */
export function groupSpots(spots: readonly ReviewSpot[]): ReviewGroup[] {
  const groups = new Map<string, ReviewSpot[]>();
  for (const spot of spots) {
    const key = spot.groupKey || spot.id;
    groups.set(key, [...(groups.get(key) ?? []), spot]);
  }
  return [...groups.entries()]
    .map(([key, items]) => ({
      key,
      loggedAt: items.reduce((latest, item) => (item.loggedAt > latest ? item.loggedAt : latest), ''),
      technicianName: items[0]?.technicianName ?? '',
      complaintNumbers: [...new Set(items.flatMap(item => item.complaintNumbers))],
      spots: items,
      level: highestLevel(items.map(item => item.activityLevel)),
    }))
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt) || a.key.localeCompare(b.key));
}

export function withinSameLocation(a: Pinned, b: Pinned): boolean {
  if (a.id === b.id) return true;
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) return false;
  return haversineFeet(a.latitude, a.longitude, b.latitude, b.longitude) <= SAME_LOCATION_FEET;
}

export type LocationSplit = { anchorId: string; spotIds: string[]; nearbyIds: string[] };

/**
 * Splits the ticked pins into one request per location. Each request is a 500-foot circle around one pin:
 * the pin with the most ticked pins near it goes first. Unticked pins inside a circle are offered as nearby.
 */
export function splitByLocation(selectedIds: readonly string[], available: readonly Pinned[], anchorId?: string): LocationSplit[] {
  const chosen = new Set(selectedIds);
  let remaining = available.filter(spot => chosen.has(spot.id));
  let others = available.filter(spot => !chosen.has(spot.id));
  const splits: LocationSplit[] = [];
  while (remaining.length) {
    const forced = splits.length ? undefined : remaining.find(spot => spot.id === anchorId);
    const near = (anchor: Pinned) => remaining.filter(spot => withinSameLocation(anchor, spot));
    const anchor = forced ?? remaining.reduce((best, spot) => (near(spot).length > near(best).length ? spot : best));
    const spots = near(anchor);
    const nearby = others.filter(spot => withinSameLocation(anchor, spot));
    splits.push({ anchorId: anchor.id, spotIds: spots.map(spot => spot.id), nearbyIds: nearby.map(spot => spot.id) });
    const used = new Set([...spots, ...nearby].map(spot => spot.id));
    remaining = remaining.filter(spot => !used.has(spot.id));
    others = others.filter(spot => !used.has(spot.id));
  }
  return splits;
}

const joinText = (values: readonly string[]) => [...new Set(values.map(value => value.trim()).filter(Boolean))].join('\n');
const sum = (values: ReadonlyArray<number | null>) => {
  const known = values.filter((value): value is number => value !== null);
  return known.length ? known.reduce((total, value) => total + value, 0) : null;
};

export type MergedActivity = {
  signs: string[];
  signLevels: SignLevelMap;
  activityLevel: SignLevel | null;
  pests: BaitingPest[];
  otherActivity: string;
  foodAndGarbageSources: string;
  harborageSitesObserved: string;
  treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null;
  dateObserved: string;
  complaintIds: string[];
  complaintNumbers: string[];
  photos: ReviewPhoto[];
};

/** What several pins add up to on one request. Technicians' free-text notes are left out: they stay internal. */
export function mergeSpots(spots: readonly ReviewSpot[]): MergedActivity {
  const signs = [...new Set(spots.flatMap(spot => spot.signs))];
  const signLevels: SignLevelMap = {};
  for (const sign of signs) {
    const levels = spots.filter(spot => spot.signs.includes(sign)).flatMap(spot => Object.values(pickSignLevels([sign], spot.signLevels)));
    const level = highestLevel(levels);
    if (level) signLevels[sign] = level;
  }
  const flags = spots.map(spot => parseCatchBasinNotes(spot.otherActivity));
  const catchBasin = {
    cockroachesInCatchBasin: flags.some(item => item.cockroachesInCatchBasin),
    mosquitoLarvaeInCatchBasin: flags.some(item => item.mosquitoLarvaeInCatchBasin),
  };
  return {
    signs,
    signLevels,
    activityLevel: highestLevel([...spots.map(spot => spot.activityLevel), highestSignLevel(signs, signLevels) ?? '']),
    pests: normalizePestsWithCatchBasin([...new Set(spots.flatMap(spot => spot.pests))] as BaitingPest[], catchBasin),
    otherActivity: encodeCatchBasinNotes({ ...catchBasin, otherActivityNote: '' }),
    foodAndGarbageSources: joinText(spots.map(spot => spot.foodAndGarbageSources)),
    harborageSitesObserved: joinText(spots.map(spot => spot.harborageSitesObserved)),
    treeWellsWithActivity: sum(spots.map(spot => spot.treeWellsWithActivity)),
    catchBasinsWithActivity: sum(spots.map(spot => spot.catchBasinsWithActivity)),
    dateObserved: spots.reduce((latest, spot) => (spot.dateObserved > latest ? spot.dateObserved : latest), ''),
    complaintIds: [...new Set(spots.flatMap(spot => spot.complaintIds))],
    complaintNumbers: [...new Set(spots.flatMap(spot => spot.complaintNumbers))],
    photos: [...new Map(spots.flatMap(spot => spot.photos).map(photo => [photo.url, photo])).values()],
  };
}
