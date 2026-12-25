import type { ActivityMapPayload, MapRecord } from './activity-map.types';
import { haversineFeet } from './baiting-logic';
import { isRequestOpen } from './locations';
import { cutoffDayForRange } from './map-filters';
import { pinPest, recordTitle } from './map-pins';
import { complaintStatusTone } from './status';

/** Area history (spec 4.8): everything recorded near one point, with recent and older records told apart. */
export const AREA_RADII = [
  { feet: 500, label: '500 ft' },
  { feet: 1320, label: '¼ mile' },
  { feet: 2640, label: '½ mile' },
] as const;
export type AreaFeet = (typeof AREA_RADII)[number]['feet'];
export const DEFAULT_AREA_FEET: AreaFeet = 500;
export const isAreaFeet = (value: number): value is AreaFeet => AREA_RADII.some(radius => radius.feet === value);
export const feetToMeters = (feet: number) => feet * 0.3048;

export type AreaPoint = { latitude: number; longitude: number };
export type HistoryEntry = { key: string; record: MapRecord; recent: boolean };

/** What the map key lists, and what its buttons narrow the map and the list to. Rats, "no activity" and other pests are all `activity`. */
export const AREA_KINDS = ['complaints', 'activity', 'requests', 'pestec', 'mosquitoes', 'cockroaches'] as const;
export type AreaKind = (typeof AREA_KINDS)[number];
export const AREA_KIND_LABELS: Record<AreaKind, string> = {
  complaints: 'Complaint',
  activity: 'Activity',
  requests: 'Baiting request',
  pestec: 'Treatment visit',
  mosquitoes: 'Mosquitoes',
  cockroaches: 'Cockroaches',
};

export function areaKindOf(record: MapRecord): AreaKind {
  const pest = pinPest(record);
  if (pest) return pest === 'Mosquitoes' ? 'mosquitoes' : 'cockroaches';
  return record.kind === 'areas' ? 'activity' : record.kind;
}

/** The kinds in a page address (`show=requests,pestec`). Nothing, or every kind, means no filter. */
export function parseShow(value: unknown): AreaKind[] {
  const asked = new Set(typeof value === 'string' ? value.split(',') : []);
  const kinds = AREA_KINDS.filter(kind => asked.has(kind));
  return kinds.length === AREA_KINDS.length ? [] : kinds;
}
export const showParam = (kinds: readonly AreaKind[]) => parseShow(kinds.join(',')).join(',') || undefined;

/** Tapping a kind in the map key: the first tap shows only that kind, more taps add to it, and untapping the last shows everything again. */
export const toggleKind = (kinds: readonly AreaKind[], kind: AreaKind): AreaKind[] =>
  parseShow((kinds.includes(kind) ? kinds.filter(item => item !== kind) : [...kinds, kind]).join(','));

export const AREA_SORTS = ['newest', 'oldest', 'place'] as const;
export type AreaSort = (typeof AREA_SORTS)[number];
export const DEFAULT_AREA_SORT: AreaSort = 'newest';
export const isAreaSort = (value: unknown): value is AreaSort => (AREA_SORTS as readonly unknown[]).includes(value);

/** One line of the list. A Pestec visit is one row however many points it treated. */
export type HistoryRow = {
  key: string;
  kind: AreaKind;
  /** Newest first. More than one only for the points of one Pestec visit. */
  entries: HistoryEntry[];
  dateDay: string;
  recent: boolean;
  /** The words shown for where it is. For a visit, what its points' names share. */
  title: string;
  /** What the row is filed under when the list is sorted by place. A visit goes with its request. */
  place: string;
  /** What each point's name adds to the title ("point 1"), in the order of `entries`. Empty for a single record. */
  pointNames: string[];
};
export type HistorySection = { key: string; heading: string; rows: HistoryRow[] };

export type AreaHistory = {
  /** Newest first. Undated records come last. */
  entries: HistoryEntry[];
  /** The same records as rows, newest first. */
  rows: HistoryRow[];
  /** How many rows of each kind, whatever is filtered. */
  kindCounts: Record<AreaKind, number>;
  recentActivity: number;
  olderActivity: number;
  /** Complaints still being worked on: not Closed and not No Activity. */
  openComplaints: number;
  closedComplaints: number;
  /** Requests Pestec has and hasn't finished. */
  openRequests: number;
  /** Pestec visits that baited at least one point. */
  baitedVisits: number;
  lastBaited: string;
};

/** A box that contains the circle, for the database query. The exact distance is checked afterwards. */
export function areaBox(center: AreaPoint, feet: number) {
  // Slightly generous, so rounding never drops a record on the edge.
  const latitude = (feet / 364_000) * 1.02;
  const longitude = latitude / Math.max(0.01, Math.cos((center.latitude * Math.PI) / 180));
  return { south: center.latitude - latitude, north: center.latitude + latitude, west: center.longitude - longitude, east: center.longitude + longitude };
}

export function withinArea(record: { latitude: number | null; longitude: number | null }, center: AreaPoint, feet: number): boolean {
  return record.latitude !== null && record.longitude !== null
    && haversineFeet(center.latitude, center.longitude, record.latitude, record.longitude) <= feet;
}

const TRAILING = /[\s,;:·#(-]+$/;
const LEADING = /^[\s,;:·#)-]+/;

/** What every name starts with, in whole words: "Fell St point 1" and "Fell St point 2" give "Fell St". '' when they share too little. */
function sharedTitle(titles: string[]): string {
  const [first, ...others] = titles;
  let length = first.length;
  for (const title of others) {
    let same = 0;
    while (same < length && same < title.length && first[same] === title[same]) same += 1;
    length = same;
  }
  // Never cut a word or a number in half.
  if (titles.some(title => length > 0 && /\S/.test(title[length] ?? '') && /\S/.test(title[length - 1]))) length = first.lastIndexOf(' ', length - 1) + 1;
  let shared = first.slice(0, length).replace(TRAILING, '');
  // A bare number says little on its own, so "point" goes with it.
  const rest = titles.map(title => title.slice(shared.length).replace(LEADING, ''));
  if (rest.some(Boolean) && rest.every(part => part.length <= 3)) shared = shared.slice(0, shared.lastIndexOf(' ') + 1).replace(TRAILING, '');
  return shared.length >= 6 ? shared : '';
}

function buildRows(entries: HistoryEntry[]): HistoryRow[] {
  const requestTitles = new Map(entries.filter(({ record }) => record.kind === 'requests').map(({ record }) => [record.id, recordTitle(record)]));
  const groups = new Map<string, HistoryEntry[]>();
  for (const entry of entries) {
    const { record } = entry;
    const visit = record.kind === 'pestec' && record.visitId ? `visit:${record.visitId}:${record.dateDay}` : entry.key;
    const group = groups.get(visit);
    if (group) group.push(entry);
    else groups.set(visit, [entry]);
  }
  return [...groups.values()].map(group => {
    const [first] = group;
    const titles = group.map(entry => recordTitle(entry.record));
    const requestTitle = first.record.kind === 'pestec' ? requestTitles.get(first.record.requestId) : undefined;
    const many = group.length > 1;
    // With no request in the area and nothing in common, the row takes the first point's name and lists every name in full.
    const named = many ? requestTitle || sharedTitle(titles) : '';
    const title = named || titles[0];
    return {
      key: first.key,
      kind: areaKindOf(first.record),
      entries: group,
      dateDay: first.record.dateDay,
      recent: group.some(entry => entry.recent),
      title,
      place: requestTitle || title,
      pointNames: many ? titles.map((name, index) => (named && name.startsWith(named) ? name.slice(named.length).replace(LEADING, '') || `Point ${index + 1}` : name)) : [],
    };
  });
}

/** The rows under their headings: by year for the two date orders, by place for the third. */
export function historySections(rows: readonly HistoryRow[], sort: AreaSort): HistorySection[] {
  const sections = new Map<string, HistorySection>();
  const add = (key: string, heading: string, row: HistoryRow) => {
    const section = sections.get(key);
    if (section) section.rows.push(row);
    else sections.set(key, { key, heading, rows: [row] });
  };
  if (sort === 'place') {
    // `rows` is newest first, so a place sits where its newest record does.
    for (const row of rows) add(row.place.trim().toLowerCase(), row.place, row);
    return [...sections.values()];
  }
  const dated = rows.filter(row => row.dateDay);
  for (const row of sort === 'oldest' ? [...dated].reverse() : dated) add(row.dateDay.slice(0, 4), row.dateDay.slice(0, 4), row);
  for (const row of rows) if (!row.dateDay) add('none', 'No date', row);
  return [...sections.values()];
}

export function buildAreaHistory(data: Pick<ActivityMapPayload, 'today' | 'complaints' | 'areas' | 'requests' | 'pestec'>, center: AreaPoint, feet: number): AreaHistory {
  const cutoff = cutoffDayForRange(data.today, '90') ?? '';
  const records = new Map<string, MapRecord>();
  for (const record of [...data.complaints, ...data.areas, ...data.requests, ...(data.pestec ?? [])]) {
    if (withinArea(record, center, feet)) records.set(`${record.kind}:${record.id}`, record);
  }
  const entries = [...records]
    .map(([key, record]) => ({ key, record, recent: Boolean(record.dateDay) && record.dateDay >= cutoff }))
    .sort((a, b) => b.record.dateDay.localeCompare(a.record.dateDay) || a.key.localeCompare(b.key));
  const rows = buildRows(entries);

  const activity = entries.filter(({ record }) => record.kind === 'areas' && !record.noActivityObserved && !record.otherPestsOnly);
  const complaints = entries.flatMap(({ record }) => (record.kind === 'complaints' ? [record] : []));
  const openComplaints = complaints.filter(record => complaintStatusTone(record.status) !== 'quiet').length;
  const baited = entries.flatMap(({ record }) => (record.kind === 'pestec' && record.treated === 'Baited' ? [record] : []));
  return {
    entries,
    rows,
    kindCounts: Object.fromEntries(AREA_KINDS.map(kind => [kind, rows.filter(row => row.kind === kind).length])) as Record<AreaKind, number>,
    recentActivity: activity.filter(entry => entry.recent).length,
    olderActivity: activity.filter(entry => !entry.recent).length,
    openComplaints,
    closedComplaints: complaints.length - openComplaints,
    openRequests: entries.filter(({ record }) => record.kind === 'requests' && isRequestOpen(record)).length,
    baitedVisits: new Set(baited.map(record => record.visitId || record.id)).size,
    lastBaited: baited[0]?.dateDay ?? '',
  };
}
