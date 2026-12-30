import { sfDayOf } from './pestec-timing';
import { signLabels, type SignLevelMap } from './sign-levels';

/** One logged pin as it appears in the table on a baiting request. The same rows go to Pestec. */
export type ActivityRow = {
  /** YYYY-MM-DD */
  date: string;
  time: string;
  activity: string;
  severity: string;
  latitude: number | null;
  longitude: number | null;
  address: string;
  /** Where at that address, such as "NW corner". */
  exactSpot: string;
};

const TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });

/** San Francisco time of day, or '' when the time wasn't recorded. */
export function sfTime(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? TIME.format(time) : '';
}

/**
 * The time of day beside a date, or '' when the time is from another San Francisco day. A sighting entered on a
 * later day has no time of its own: the saved time is when it was typed in.
 */
export function sfTimeOn(day: string, iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  return day && sfDayOf(new Date(time)) !== day.slice(0, 10) ? '' : sfTime(iso);
}

/**
 * Seen before it was entered: on an earlier San Francisco day than it was logged, or a mosquito report the
 * technician gave an earlier time. A record with no day or no logged time has nothing to compare, so it isn't marked.
 */
export function wasBackdated(item: { dateObserved: string; loggedAt: string; reportType?: string }): boolean {
  if (item.reportType === 'Backdated report') return true;
  const time = Date.parse(item.loggedAt);
  return Boolean(item.dateObserved) && Number.isFinite(time) && item.dateObserved.slice(0, 10) < sfDayOf(new Date(time));
}

// The date and time are formatted apart because Safari, and Bun on a Mac, join them with "at" instead of a comma.
const DATE = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' });

/** "Dec 22, 2026, 10:15 AM" in San Francisco, or '' when the time wasn't recorded. */
export function sfDateTime(iso: string | null | undefined): string {
  const time = Date.parse(iso ?? '');
  return Number.isFinite(time) ? `${DATE.format(time)}, ${TIME.format(time)}`.replace(/\u202f/g, ' ') : '';
}

/** "100 Main St, near 2nd St, 94110". */
export const placeAddress = (location?: string | null, crossStreet?: string | null, zipCode?: string | null) =>
  [location, crossStreet ? `near ${crossStreet}` : '', zipCode].filter(Boolean).join(', ');

export function activityRow(input: {
  dateObserved: string; loggedAt: string; pests: readonly string[]; signs: readonly string[]; signLevels: SignLevelMap; activityLevel: string;
  latitude: number | null; longitude: number | null; location: string; crossStreet: string; zipCode: string; exactSpot: string;
}): ActivityRow {
  return {
    date: input.dateObserved.slice(0, 10),
    time: sfTimeOn(input.dateObserved, input.loggedAt),
    activity: [...input.pests, ...signLabels(input.signs, input.signLevels)].join(', ') || 'Rodent activity',
    severity: input.activityLevel,
    latitude: input.latitude,
    longitude: input.longitude,
    address: placeAddress(input.location, input.crossStreet, input.zipCode),
    exactSpot: input.exactSpot,
  };
}

export const gpsText = (row: Pick<ActivityRow, 'latitude' | 'longitude'>) =>
  (row.latitude === null || row.longitude === null ? '' : `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}`);
