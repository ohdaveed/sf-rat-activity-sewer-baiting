import type { ActivityLevelOption, OfflineActivityAreaPayload, PestOption, SignOption } from './offline-queue';
import { isTreatmentPoint, needsTreatment, TREATMENT_POINTS, type TreatmentPoint } from './locations';
import { pinTitle, type NewPlace, type PlaceChoice } from './pin-place';
import { highestSignLevel, parseSignLevels, pickSignLevels, signsMissingLevel, type SignLevelMap } from './sign-levels';

// A logging session: pins kept on the phone until the technician sends them to the supervisor as one group.

export const DRAFT_SIGNS = ['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'] as const satisfies readonly SignOption[];
export const DRAFT_PESTS = ['Rats', 'Mice', 'Cockroaches', 'Other pest'] as const satisfies readonly PestOption[];

export const NOT_SURE = 'Not sure';
export const DRAFT_TREATMENT_POINTS = [...TREATMENT_POINTS, NOT_SURE] as const;

export type DraftPin = {
  /** Also the record's submissionKey, so a retry never saves the pin twice. */
  id: string;
  loggedAt: string;
  dateObserved: string;
  latitude: number;
  longitude: number;
  location: string;
  crossStreet: string;
  zipCode: string;
  locationType: string;
  signs: SignOption[];
  signLevels: SignLevelMap;
  pests: PestOption[];
  cockroachesInCatchBasin: boolean;
  mosquitoLarvaeInCatchBasin: boolean;
  foodAndGarbageSources: string;
  harborageSitesObserved: string;
  treeWells: string;
  catchBasins: string;
  details: string;
  photos: Array<{ url: string; filename: string }>;
  /** What Pestec should treat here. '' means the technician hasn't answered; "Not sure" leaves it to a supervisor. */
  treatmentPoint: TreatmentPoint | typeof NOT_SURE | '';
  /** Where the crew should look, such as "NW corner". Pestec sees it. */
  exactSpot: string;
  /** The technician said they couldn't take a photo. */
  photoSkipped: boolean;
  /** The location the technician picked. '' means the app works it out. */
  place: PlaceChoice;
};

/** `places` keeps new locations known after the pin they came from has been sent. */
export type ActivityDraft = { groupKey: string; pins: DraftPin[]; places?: Record<string, NewPlace> };

export function newPin(id: string, point: { latitude: number; longitude: number }, now: Date): DraftPin {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return {
    id, loggedAt: now.toISOString(), dateObserved: day, latitude: point.latitude, longitude: point.longitude,
    location: '', crossStreet: '', zipCode: '', locationType: '', signs: [], signLevels: {}, pests: [],
    cockroachesInCatchBasin: false, mosquitoLarvaeInCatchBasin: false, foodAndGarbageSources: '', harborageSitesObserved: '',
    treeWells: '', catchBasins: '', details: '', photos: [], treatmentPoint: '', exactSpot: '', photoSkipped: false, place: '',
  };
}

export { pinTitle };

const isCount = (value: string) => value.trim() === '' || (/^\d{1,3}$/.test(value.trim()));

/** What still needs fixing before this pin can be sent. `waitingPhotos` counts photos kept on the phone until there's signal. */
export function pinProblem(pin: DraftPin, waitingPhotos = 0): string {
  const missing = signsMissingLevel(pin.signs, pin.signLevels);
  if (missing.length) return `Choose Low, Moderate or High for ${missing.join(', ')}.`;
  if (!isCount(pin.treeWells) || !isCount(pin.catchBasins)) return 'Counts must be whole numbers.';
  if (!pin.treatmentPoint) return 'Choose what Pestec should treat here, or "Not sure".';
  if (!needsTreatment(pin.treatmentPoint)) return '';
  if (!pin.signs.length && !pin.pests.length) return 'Add at least one sign or pest.';
  if (!pin.exactSpot.trim()) return 'Say where exactly, such as "NW corner".';
  if (!pin.photos.length && !waitingPhotos && !pin.photoSkipped) return 'Add a photo, or tick "Couldn’t take a photo".';
  return '';
}

const LOCATION_TYPES = ['Residential', 'Business', 'Park', 'Street / Sidewalk', 'Other'] as const;
const count = (value: string) => (value.trim() === '' ? null : Number(value.trim()));

export function pinPayload(pin: DraftPin, groupKey: string, complaintId?: string, place: Pick<OfflineActivityAreaPayload, 'locationRecordId' | 'newLocation'> = {}, waitingPhotos = 0): OfflineActivityAreaPayload {
  return {
    complaintId: complaintId || undefined,
    groupKey,
    loggedAt: pin.loggedAt,
    dateObserved: pin.dateObserved,
    location: pinTitle(pin),
    crossStreet: pin.crossStreet || undefined,
    zipCode: pin.zipCode || undefined,
    locationType: LOCATION_TYPES.find(type => type === pin.locationType) ?? null,
    latitude: pin.latitude,
    longitude: pin.longitude,
    signsObserved: pin.signs,
    signLevels: pin.signs.length ? pickSignLevels(pin.signs, pin.signLevels) as Record<string, ActivityLevelOption> : undefined,
    activityLevel: highestSignLevel(pin.signs, pin.signLevels),
    pestsObserved: pin.pests,
    cockroachesInCatchBasin: pin.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: pin.mosquitoLarvaeInCatchBasin,
    foodAndGarbageSources: pin.foodAndGarbageSources || undefined,
    harborageSitesObserved: pin.harborageSitesObserved || undefined,
    treeWellsWithActivity: count(pin.treeWells),
    catchBasinsWithActivity: count(pin.catchBasins),
    details: pin.details || undefined,
    photos: pin.photos,
    treatmentPoint: isTreatmentPoint(pin.treatmentPoint) ? pin.treatmentPoint : undefined,
    exactSpot: pin.exactSpot.trim() || undefined,
    photoSkipped: (pin.photoSkipped && !pin.photos.length && !waitingPhotos) || undefined,
    ...place,
  };
}

/** Reads a saved session, skipping anything malformed. Returns null when there is nothing to restore. */
export function readActivityDraft(raw: string | null): ActivityDraft | null {
  if (!raw) return null;
  let value: { groupKey?: unknown; pins?: unknown; places?: unknown } | null;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value.groupKey !== 'string' || value.groupKey.length < 8 || !Array.isArray(value.pins)) return null;
  const pins = value.pins.flatMap((item: unknown): DraftPin[] => {
    if (!item || typeof item !== 'object') return [];
    const saved = item as Record<string, unknown>;
    const { id, latitude, longitude, loggedAt } = saved;
    if (typeof id !== 'string' || id.length < 8 || typeof loggedAt !== 'string' || Number.isNaN(Date.parse(loggedAt))) return [];
    if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    const pin = newPin(id, { latitude, longitude }, new Date(loggedAt));
    for (const key of ['location', 'crossStreet', 'zipCode', 'locationType', 'foodAndGarbageSources', 'harborageSitesObserved', 'treeWells', 'catchBasins', 'details', 'exactSpot', 'place'] as const) {
      if (typeof saved[key] === 'string') pin[key] = saved[key];
    }
    if (Array.isArray(saved.signs)) pin.signs = DRAFT_SIGNS.filter(sign => (saved.signs as unknown[]).includes(sign));
    pin.signLevels = pickSignLevels(pin.signs, parseSignLevels(saved.signLevels));
    if (Array.isArray(saved.pests)) pin.pests = DRAFT_PESTS.filter(pest => (saved.pests as unknown[]).includes(pest));
    if (isTreatmentPoint(saved.treatmentPoint) || saved.treatmentPoint === NOT_SURE) pin.treatmentPoint = saved.treatmentPoint;
    pin.photoSkipped = saved.photoSkipped === true;
    pin.cockroachesInCatchBasin = saved.cockroachesInCatchBasin === true;
    pin.mosquitoLarvaeInCatchBasin = saved.mosquitoLarvaeInCatchBasin === true;
    if (Array.isArray(saved.photos)) {
      pin.photos = saved.photos.flatMap((photo: { url?: unknown; filename?: unknown } | null) =>
        typeof photo?.url === 'string' && /^https?:\/\//.test(photo.url) && typeof photo.filename === 'string' ? [{ url: photo.url, filename: photo.filename }] : []);
    }
    return [pin];
  });
  if (!pins.length) return null;
  const places = readPlaces(value.places);
  return { groupKey: value.groupKey, pins, ...(Object.keys(places).length ? { places } : {}) };
}

function readPlaces(value: unknown): Record<string, NewPlace> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value as Record<string, Partial<NewPlace> | null>).flatMap(([key, place]) =>
    (place && place.key === key && typeof place.address === 'string' && typeof place.latitude === 'number' && typeof place.longitude === 'number'
      && (place.kind === 'Property' || place.kind === 'Street spot') ? [[key, place as NewPlace]] : [])));
}
