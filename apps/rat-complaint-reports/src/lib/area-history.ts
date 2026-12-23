import type { ActivityMapPayload, MapRecord } from './activity-map.types';
import { haversineFeet } from './baiting-logic';
import { cutoffDayForRange } from './map-filters';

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
export type AreaHistory = {
  /** Newest first. Undated records come last. */
  entries: HistoryEntry[];
  years: Array<{ year: string; entries: HistoryEntry[] }>;
  recentActivity: number;
  olderActivity: number;
  complaints: number;
  recentComplaints: number;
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

export function buildAreaHistory(data: Pick<ActivityMapPayload, 'today' | 'complaints' | 'areas' | 'requests' | 'pestec'>, center: AreaPoint, feet: number): AreaHistory {
  const cutoff = cutoffDayForRange(data.today, '90') ?? '';
  const records = new Map<string, MapRecord>();
  for (const record of [...data.complaints, ...data.areas, ...data.requests, ...(data.pestec ?? [])]) {
    if (withinArea(record, center, feet)) records.set(`${record.kind}:${record.id}`, record);
  }
  const entries = [...records]
    .map(([key, record]) => ({ key, record, recent: Boolean(record.dateDay) && record.dateDay >= cutoff }))
    .sort((a, b) => b.record.dateDay.localeCompare(a.record.dateDay) || a.key.localeCompare(b.key));

  const years: AreaHistory['years'] = [];
  for (const entry of entries) {
    const year = entry.record.dateDay.slice(0, 4) || 'No date';
    const last = years[years.length - 1];
    if (last?.year === year) last.entries.push(entry);
    else years.push({ year, entries: [entry] });
  }

  const activity = entries.filter(({ record }) => record.kind === 'areas' && !record.noActivityObserved && !record.otherPestsOnly);
  const complaints = entries.filter(({ record }) => record.kind === 'complaints');
  return {
    entries,
    years,
    recentActivity: activity.filter(entry => entry.recent).length,
    olderActivity: activity.filter(entry => !entry.recent).length,
    complaints: complaints.length,
    recentComplaints: complaints.filter(entry => entry.recent).length,
    lastBaited: entries.find(({ record }) => record.kind === 'pestec' && record.treated === 'Baited')?.record.dateDay ?? '',
  };
}
