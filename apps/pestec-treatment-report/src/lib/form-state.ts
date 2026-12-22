import { emptyLocation, type LocationInput, type VisitInput } from './pestec-form';

// What the page edits. Numbers stay as typed text until submit, so "0." or "1.5" can be typed.
export type FormLocation = Omit<LocationInput, 'baitPlaced' | 'baitConsumed' | 'latitude' | 'longitude' | 'treated'> & {
  key: string;
  /** Null until they answer: a guess here would report bait nobody placed. */
  treated: LocationInput['treated'] | null;
  baitPlaced: string;
  baitConsumed: string;
  latitude: string;
  longitude: string;
  showMosquito: boolean;
};
export type FormVisit = Omit<VisitInput, 'visitType'> & { visitType: VisitInput['visitType'] | null };
export type FormState = { visit: FormVisit; locations: FormLocation[] };

export const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function newFormLocation(seed: Partial<FormLocation> = {}): FormLocation {
  const base = emptyLocation();
  return { ...base, treated: null, key: newKey(), baitPlaced: '', baitConsumed: '', latitude: '', longitude: '', showMosquito: false, ...seed };
}

const toNumber = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : Number.NaN;
};

/** The shape the shared schema checks. */
export function toSubmission(state: FormState) {
  return {
    visit: state.visit,
    locations: state.locations.map(({ key: _key, showMosquito: _show, baitPlaced, baitConsumed, latitude, longitude, ...row }) => ({
      ...row,
      baitPlaced: toNumber(baitPlaced),
      baitConsumed: toNumber(baitConsumed),
      latitude: toNumber(latitude),
      longitude: toNumber(longitude),
    })),
  };
}

/** Field errors keyed like "visit.dateResponded" or "locations.0.baitUnit". */
export function errorMap(issues: Array<{ path: PropertyKey[]; message: string }>) {
  const map: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.');
    if (!map[key]) map[key] = issue.message;
  }
  return map;
}
