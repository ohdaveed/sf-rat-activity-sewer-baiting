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

const DATE_TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "Dec 22, 2026, 10:15 AM" in San Francisco, or '' when the time wasn't recorded. */
export function sfDateTime(iso: string | null | undefined): string {
  const time = Date.parse(iso ?? '');
  return Number.isFinite(time) ? DATE_TIME.format(time).replace(/\u202f/g, ' ') : '';
}

export function activityRow(input: {
  dateObserved: string; loggedAt: string; pests: readonly string[]; signs: readonly string[]; signLevels: SignLevelMap; activityLevel: string;
  latitude: number | null; longitude: number | null; location: string; crossStreet: string; zipCode: string; exactSpot: string;
}): ActivityRow {
  return {
    date: input.dateObserved.slice(0, 10),
    time: sfTime(input.loggedAt),
    activity: [...input.pests, ...signLabels(input.signs, input.signLevels)].join(', ') || 'Rodent activity',
    severity: input.activityLevel,
    latitude: input.latitude,
    longitude: input.longitude,
    address: [input.location, input.crossStreet ? `near ${input.crossStreet}` : '', input.zipCode].filter(Boolean).join(', '),
    exactSpot: input.exactSpot,
  };
}

export const gpsText = (row: Pick<ActivityRow, 'latitude' | 'longitude'>) =>
  (row.latitude === null || row.longitude === null ? '' : `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}`);
