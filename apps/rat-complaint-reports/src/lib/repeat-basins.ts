import { formatFullDay } from './dates';
import { STREET_SIDES, type StreetSide } from './pest-details';
import { addDays, type TreatmentFailure } from './treatment-failures';

export const REPEAT_TIMES = 2;
export const REPEAT_DAYS = 365;
/** Two pins this close, on the same corner, are the same catch basin. */
export const SAME_BASIN_FEET = 100;

export type BasinSighting = Omit<TreatmentFailure, 'photos' | 'photoSkipped' | 'technicianName' | 'resolutionNote'>;

/** Catch basins where Pestec's treatment failed on two or more days in the last 12 months. */
export type RepeatBasin = {
  key: string;
  /** False when a corner or pin is missing, or the corner was only described, so a person has to check it's the same catch basin. */
  confirmed: boolean;
  /** The corners, or what was typed. */
  place: string;
  /** Different days. Two reports on one day count once. */
  times: number;
  days: string[];
  /** Newest first. */
  sightings: BasinSighting[];
};

/** Words after a corner that could mean another one: "NW corner or NE corner", "NW corner across from the bus stop". */
const UNSURE = /\b(?:n|s|e|w|nw|ne|sw|se|(?:north|south|east|west)\w*|or|not|across|opposite|between|maybe)\b|\?/;
/** The corners a spot names: "NW corner", or "NW corner by the bus stop". A part that could mean another corner names none, so a person checks. */
export function cornersOf(spot: string): StreetSide[] {
  const parts = spot.split(',').map(part => part.trim().toLowerCase());
  return STREET_SIDES.filter(name => {
    const side = name.toLowerCase();
    return parts.some(part => part === side || (part.startsWith(`${side} `) && !UNSURE.test(part.slice(side.length))));
  });
}

const hasPin = (item: BasinSighting) => item.latitude !== null && item.longitude !== null;
const placeName = (item: BasinSighting) => `${item.location}|${item.zipCode}`.trim().toLowerCase();

/** Feet between two pins. Without pins, the same written address could be the same place, and a person has to check. */
function feetApart(a: BasinSighting, b: BasinSighting) {
  if (!hasPin(a) || !hasPin(b)) return a.location && placeName(a) === placeName(b) ? 0 : Infinity;
  const east = (b.longitude! - a.longitude!) * 111_320 * Math.cos((a.latitude! * Math.PI) / 180);
  const north = (b.latitude! - a.latitude!) * 110_540;
  return Math.hypot(east, north) * 3.28084;
}

/** Two different corners are never the same catch basin, however close. */
const otherCorner = (a: BasinSighting, b: BasinSighting) => {
  const [first, second] = [cornersOf(a.exactSpot), cornersOf(b.exactSpot)];
  return first.length > 0 && second.length > 0 && !first.some(corner => second.includes(corner));
};
const couldBeSame = (a: BasinSighting, b: BasinSighting) => !otherCorner(a, b) && feetApart(a, b) <= SAME_BASIN_FEET;

/** Each sighting joins the nearest group whose first pin is close enough. Measuring from the first pin stops groups creeping along a street. */
function groupByPlace(sightings: BasinSighting[]) {
  const groups: BasinSighting[][] = [];
  for (const item of sightings) {
    const [near] = groups.filter(group => couldBeSame(group[0], item)).map(group => ({ group, feet: feetApart(group[0], item) })).sort((a, b) => a.feet - b.feet);
    if (near) near.group.push(item);
    else groups.push([item]);
  }
  return groups;
}

const daysOf = (sightings: BasinSighting[]) => [...new Set(sightings.map(item => item.dateObserved))].sort();

export function findRepeatBasins(failures: readonly BasinSighting[], today: string): RepeatBasin[] {
  const since = addDays(today, -REPEAT_DAYS);
  const recent = failures
    .filter(item => item.stillFailure && item.status !== 'Not a failure' && item.dateObserved > since && item.dateObserved <= today)
    .sort((a, b) => a.dateObserved.localeCompare(b.dateObserved) || a.activityId.localeCompare(b.activityId));
  const build = (sightings: BasinSighting[], confirmed: boolean, place: string): RepeatBasin => {
    const days = daysOf(sightings);
    return { key: `${place}|${sightings.map(item => item.activityId).join(',')}`, confirmed, place, times: days.length, days, sightings: [...sightings].reverse() };
  };
  const isRepeat = (sightings: BasinSighting[]) => daysOf(sightings).length >= REPEAT_TIMES;

  // Corners that failed on exactly the same reports are listed together, so one intersection isn't four entries.
  const byReports = new Map<string, { corners: StreetSide[]; sightings: BasinSighting[] }>();
  for (const corner of STREET_SIDES) {
    for (const sightings of groupByPlace(recent.filter(item => hasPin(item) && cornersOf(item.exactSpot).includes(corner))).filter(isRepeat)) {
      const key = sightings.map(item => item.activityId).join(',');
      const entry = byReports.get(key);
      if (entry) entry.corners.push(corner);
      else byReports.set(key, { corners: [corner], sightings });
    }
  }
  const confirmed = [...byReports.values()].map(entry => build(entry.sightings, true, entry.corners.join(', ')));

  const unclear = recent.filter(item => !hasPin(item) || !cornersOf(item.exactSpot).length);
  const possible = groupByPlace(unclear)
    .map(group => recent.filter(item => group.includes(item) || couldBeSame(group[0], item)))
    .filter(isRepeat)
    .map(sightings => build(sightings, false, [...new Set(sightings.map(item => item.exactSpot || 'No corner given'))].join(' / ')));

  const worstFirst = (a: RepeatBasin, b: RepeatBasin) => b.times - a.times || b.days[b.days.length - 1].localeCompare(a.days[a.days.length - 1]);
  return [...confirmed.sort(worstFirst), ...possible.sort(worstFirst)];
}

/** How many times each activity's catch basin has failed. Possible repeats are left out until someone checks them. */
export function repeatCounts(basins: readonly RepeatBasin[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const basin of basins.filter(item => item.confirmed)) {
    for (const { activityId } of basin.sightings) counts.set(activityId, Math.max(counts.get(activityId) ?? 0, basin.times));
  }
  return counts;
}

/** One line for each repeat catch basin in this activity. Pestec reads these, so only corners and dates go in. */
export const repeatLines = (basins: readonly RepeatBasin[], activityId: string) =>
  basins.filter(basin => basin.confirmed && basin.sightings.some(item => item.activityId === activityId))
    .map(basin => `${basin.place}: found ${basin.times} times in 12 months (${basin.days.map(formatFullDay).join('; ')})`);

export const REPEAT_COLUMNS: Array<{ header: string; csv: (basin: RepeatBasin) => string | number }> = [
  { header: 'Status', csv: basin => (basin.confirmed ? 'Repeat' : 'Possible repeat') },
  { header: 'Location', csv: basin => basin.sightings[0].location },
  { header: 'Near', csv: basin => basin.sightings[0].crossStreet },
  { header: 'ZIP', csv: basin => basin.sightings[0].zipCode },
  { header: 'Where exactly', csv: basin => basin.place },
  { header: 'Times in 12 months', csv: basin => basin.times },
  { header: 'Dates found', csv: basin => basin.days.join('; ') },
  { header: 'Found', csv: basin => [...new Set(basin.sightings.flatMap(item => (item.lifeStages.length ? item.lifeStages : ['Larvae'])))].join('; ') },
  { header: 'Pesticide we applied', csv: basin => basin.sightings.filter(item => item.pesticide).map(item => `${item.dateObserved}: ${item.pesticide}`).join('; ') },
  { header: 'Pestec notices', csv: basin => basin.sightings.map(item => `${item.dateObserved}: ${item.status}`).join('; ') },
  { header: 'Latitude', csv: basin => basin.sightings[0].latitude ?? '' },
  { header: 'Longitude', csv: basin => basin.sightings[0].longitude ?? '' },
];
