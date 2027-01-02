import type { ActivityLevelOption, OfflineActivityAreaPayload, PestOption, SignOption } from './offline-queue';
import { feetBetween, isOldPoint, isTreatmentPoint, needsTreatment, type TreatmentPoint } from './locations';
import { pinTitle, type NewPlace, type PlaceChoice } from './pin-place';
import {
  joinPlaces, LIFE_STAGES, ROACH_PLACES, sidesAndNote, STANDING_WATER, STREET_SIDES, WATER_SOURCES,
  type LifeStage, type RoachPlace, type StandingWater, type StreetSide, type WaterSource,
} from './pest-details';
import { isTreatmentFailure, newPesticide, pesticideProblem, pesticideRecords, readPesticides, type PesticideAnswer } from './pesticide';
import { highestSignLevel, parseSignLevels, pickSignLevels, SIGN_LEVELS, signsMissingLevel, type SignLevel, type SignLevelMap } from './sign-levels';

// A logging session: pins kept on the phone until the technician sends them to the supervisor as one group.

export const DRAFT_SIGNS = ['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'] as const satisfies readonly SignOption[];
/** Counted instead of rated. The ranges are saved as Low, Moderate and High. */
export const COUNTED_SIGNS: readonly SignOption[] = ['Live Rodent', 'Burrows'];
export const COUNT_LABELS: Record<SignLevel, string> = { Low: '1', Moderate: '2–4', High: '5 or more' };
/** Mice go under Other. */
export const DRAFT_PESTS = ['Rats', 'Mosquitoes', 'Cockroaches', 'Other pest'] as const satisfies readonly PestOption[];
export const FIELD_ACTIVITY_TYPES = ['Rats', 'Mosquitoes'] as const satisfies readonly PestOption[];
export const FIELD_RODENT_SIGNS = ['Live Rodent', 'Droppings', 'Damaged Toters', 'Burrows', 'Rub Marks'] as const satisfies readonly SignOption[];
export type DraftPest = (typeof DRAFT_PESTS)[number];

export const NOT_SURE = 'Not sure';
export type DraftPin = {
  /** Also the record's submissionKey, so a retry never saves the pin twice. */
  id: string;
  loggedAt: string;
  /** The day it was seen, whatever the pest. Starts as the day the pin was dropped, and the technician can make it earlier. */
  dateObserved: string;
  /** The time it was seen on that day (HH:mm), when the technician entered one. '' means when the pin was dropped. Asked only for mosquitoes, whose records keep a time. */
  seenTime: string;
  /** Seen as the pin was dropped: the phone was at the pin, or the technician said so. Only mosquitoes need it, so a pin dropped from a desk isn't stamped as a visit. */
  seenNow: boolean;
  latitude: number;
  longitude: number;
  location: string;
  crossStreet: string;
  zipCode: string;
  locationType: string;
  signs: SignOption[];
  signLevels: SignLevelMap;
  /** What the technician saw. Answers below for a pest that isn't picked stay here but are never sent. */
  pests: DraftPest[];
  /** A pesticide application logged on its own, not as a mosquito observation. */
  pesticideOnly: boolean;
  standingWater: StandingWater | '';
  waterSources: WaterSource[];
  waterOther: string;
  lifeStages: LifeStage[];
  mosquitoLevel: SignLevel | '';
  pesticideApplied: 'Yes' | 'No' | '';
  pesticides: PesticideAnswer[];
  /** When a backdated pin's pesticide was applied, as the phone's local date and time (YYYY-MM-DDTHH:mm). '' means when the mosquitoes were seen. */
  appliedAt: string;
  roachPlaces: RoachPlace[];
  roachOther: string;
  otherPest: string;
  foodAndGarbageSources: string;
  harborageSitesObserved: string;
  details: string;
  photos: Array<{ url: string; filename: string }>;
  /** What Pestec should treat here, if a supervisor has already decided. '' leaves the observation for Review. */
  treatmentPoint: TreatmentPoint | typeof NOT_SURE | '';
  sides: StreetSide[];
  /** Anything else that helps the crew find it. Pestec sees this and the side. */
  exactSpot: string;
  /** The technician said they couldn't take a photo. */
  photoSkipped: boolean;
  /** The location the technician picked. '' means the app works it out. */
  place: PlaceChoice;
  /** From a complaint: whether the complaint's map point is right for a catch basin, manhole or tree well burrow. '' means nobody has said. Never sent. */
  atAddress: 'Yes' | 'No' | '';
};

/** `places` keeps new locations known after the pin they came from has been sent. */
export type ActivityDraft = { groupKey: string; pins: DraftPin[]; places?: Record<string, NewPlace> };

/** A time as the phone's own calendar day, YYYY-MM-DD. */
export const localDay = (time: Date | number) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const dayBefore = (time: Date | number) => {
  const date = new Date(time);
  return localDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1));
};

export function newPin(id: string, point: { latitude: number; longitude: number }, now: Date): DraftPin {
  return {
    id, loggedAt: now.toISOString(), dateObserved: localDay(now), seenTime: '', seenNow: false, latitude: point.latitude, longitude: point.longitude,
    location: '', crossStreet: '', zipCode: '', locationType: '', signs: [], signLevels: {}, pests: [], pesticideOnly: false,
    standingWater: '',
    waterSources: [], waterOther: '', lifeStages: [], mosquitoLevel: '', pesticideApplied: '', pesticides: [], appliedAt: '',
    roachPlaces: [], roachOther: '', otherPest: '', foodAndGarbageSources: '', harborageSitesObserved: '',
    details: '', photos: [], treatmentPoint: '', sides: [], exactSpot: '', photoSkipped: false, place: '', atAddress: '',
  };
}

export { pinTitle };

export type ComplaintSpot = { address: string; crossStreet: string; zipCode: string; locationType: string; latitude: number | null; longitude: number | null };

/** A pin at the complaint's own spot, with its address filled in. Null when the complaint has no pin yet. */
export function complaintPin(id: string, complaint: ComplaintSpot, now: Date): DraftPin | null {
  const { latitude, longitude } = complaint;
  if (latitude === null || longitude === null) return null;
  return {
    ...newPin(id, { latitude, longitude }, now),
    location: complaint.address, crossStreet: complaint.crossStreet, zipCode: complaint.zipCode, locationType: complaint.locationType,
  };
}

/** Nothing has been answered since the app filled the pin in. A cross street found after that isn't an answer. */
export const isUnanswered = (pin: DraftPin, filled: DraftPin | null) =>
  filled !== null && JSON.stringify({ ...pin, crossStreet: '' }) === JSON.stringify({ ...filled, crossStreet: '' });

/** The pin has rats at a place Pestec should treat, so Pestec needs to find it. */
export const isToTreat = (pin: DraftPin) => pin.pests.includes('Rats') && needsTreatment(pin.treatmentPoint);
/** Pestec's monthly catch basin treatment didn't work here. */
export const isFailedBasin = (pin: DraftPin) =>
  pin.pests.includes('Mosquitoes') && isTreatmentFailure(joinPlaces(pin.waterSources, pin.waterOther), pin.lifeStages);
/** Pestec has to find this spot, so it needs a corner and a photo. */
export const needsSpot = (pin: DraftPin) => isToTreat(pin) || isFailedBasin(pin);
/** Changes the corners. An amount nobody has typed over follows them: one briquet for each catch basin. */
export function pickSides(pin: DraftPin, sides: StreetSide[]): Pick<DraftPin, 'sides' | 'pesticides'> {
  const starting = (product: PesticideAnswer['product'], corners: number) => newPesticide(product, pin.waterSources, corners).amount;
  return {
    sides,
    pesticides: pin.pesticides.map(item => (item.amount === starting(item.product, pin.sides.length) ? { ...item, amount: starting(item.product, sides.length) } : item)),
  };
}

/**
 * Changes where the water is. The choices show before the question is answered, so tapping one answers Yes.
 * It never changes an answer already given.
 */
export function pickWaterSources(pin: Pick<DraftPin, 'standingWater'>, sources: readonly WaterSource[]): Pick<DraftPin, 'standingWater' | 'waterSources'> {
  return { standingWater: pin.standingWater || (sources.length ? 'Yes' : ''), waterSources: WATER_SOURCES.filter(item => sources.includes(item)) };
}

/** How close the phone must be for a pin dropped on the map to count as a visit. */
const VISIT_FEET = 100;

/** Whether the phone is at the pin. Without a GPS reading nobody can tell, so the answer is no and the technician says. */
export function phoneAtPin(pin: Pick<DraftPin, 'latitude' | 'longitude'>, phone: { latitude: number; longitude: number; accuracy?: number | null } | null): boolean {
  const feet = phone && feetBetween(pin, phone);
  return feet !== null && feet <= VISIT_FEET;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
/** Mosquito reports always ask for a time; other activities have one when a photo supplied it. */
const timed = (pin: Pick<DraftPin, 'pests'>) => pin.pests.includes('Mosquitoes');

/** Seen before the pin was dropped: on an earlier day or, for mosquitoes, at an earlier time. */
export const isBackdated = (pin: Pick<DraftPin, 'pests' | 'dateObserved' | 'seenTime' | 'loggedAt'> & Partial<Pick<DraftPin, 'pesticideOnly' | 'appliedAt'>>) =>
  pin.dateObserved !== localDay(Date.parse(pin.loggedAt))
  || pin.seenTime !== ''
  || Boolean(pin.pesticideOnly && pin.appliedAt && Date.parse(pin.appliedAt) !== Date.parse(pin.loggedAt));

/** When it was seen, as the phone's local date and time (YYYY-MM-DDTHH:mm). '' until a backdated pin has its time. */
export const seenAt = (pin: Pick<DraftPin, 'dateObserved' | 'seenTime'>) => (DAY.test(pin.dateObserved) && TIME.test(pin.seenTime) ? `${pin.dateObserved}T${pin.seenTime}` : '');
const seenTime = (pin: DraftPin) => Date.parse(seenAt(pin));

/** A time as the phone's own clock reads it, HH:mm, the form a time input takes. */
export const clockOf = (iso: string) => { const date = new Date(iso); return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`; };

/** The time applied, on the pin's day. A cleared time keeps the day, so the form still asks for it instead of saving when the pin was dropped. */
export const appliedAtOn = (day: string, time: string) => `${day}T${time}`;

/** Whether the time applied is on the pin's own day. An older draft can hold a time on another day, so it is asked again. */
export const appliedOnDay = (pin: Pick<DraftPin, 'dateObserved' | 'appliedAt'>) => {
  const applied = Date.parse(pin.appliedAt);
  return !Number.isNaN(applied) && localDay(applied) === pin.dateObserved;
};

/** What choosing rodent activity or a pesticide application changes. A photo can set the time before this is answered, so the time moves with the answer. */
export function changeRecording(pin: DraftPin, pesticideOnly: boolean): Partial<DraftPin> {
  if (pesticideOnly) {
    // Tapping the chosen answer again changes nothing, such as a time already corrected.
    if (pin.pesticideOnly) return {};
    return { pesticideOnly, pests: [], pesticideApplied: 'Yes', ...(pin.seenTime ? { appliedAt: appliedAtOn(pin.dateObserved, pin.seenTime), seenTime: '' } : {}) };
  }
  // The day can be blank while the technician changes it. The time is still good.
  const keepsTime = pin.pesticideOnly && (appliedOnDay(pin) || (!pin.dateObserved && !Number.isNaN(Date.parse(pin.appliedAt))));
  return { pesticideOnly, pests: ['Rats'], ...(keepsTime ? { seenTime: clockOf(pin.appliedAt) } : {}), appliedAt: '' };
}

/** What typing a time changes. The time the pin was dropped, on the day it was dropped, is not an earlier time: it means seen just now. */
export const changeSeenTime = (pin: DraftPin, value: string): Partial<DraftPin> =>
  value === clockOf(pin.loggedAt) && pin.dateObserved === localDay(Date.parse(pin.loggedAt)) ? { seenTime: '', seenNow: true } : { seenTime: value };

/** The question on the form that a problem belongs to, so Send can go to it and the message can sit beside it. */
export type PinQuestion = 'pests' | 'when' | 'signs' | 'spot' | 'water' | 'waterSources' | 'lifeStages' | 'mosquitoLevel' | 'pesticideApplied' | 'pesticides' | 'pesticideUsed' | 'appliedAt' | 'roaches' | 'other' | 'photos' | 'address' | 'location';
export type PinProblem = { question: PinQuestion; message: string };
const at = (question: PinQuestion, message: string): PinProblem => ({ question, message });

/** What is wrong with when the pin was seen. One date for the whole pin, so every pest can be backdated. */
function whenProblem(pin: DraftPin, now: number) {
  const subject = pin.pesticideOnly ? 'applied' : 'seen';
  if (!DAY.test(pin.dateObserved)) return at('when', `Enter the date this was ${subject}.`);
  if (pin.dateObserved > localDay(now)) return at('when', `The date ${subject} can’t be in the future.`);
  if (!timed(pin)) {
    if (!pin.seenTime) return null;
    if (Number.isNaN(seenTime(pin))) return at('when', 'Enter the time this was seen.');
    return seenTime(pin) > now ? at('when', 'The time seen can’t be in the future.') : null;
  }
  if (!isBackdated(pin)) return pin.seenNow ? null : at('when', 'Say when you saw the mosquitoes: tap "Seen just now", or enter the date and time.');
  if (Number.isNaN(seenTime(pin))) return at('when', 'Enter the time the mosquitoes were seen.');
  return seenTime(pin) > now ? at('when', 'The time seen can’t be in the future.') : null;
}

const spotProblem = (pin: DraftPin) => (sidesAndNote(pin.sides, pin.exactSpot) ? null : at('spot', 'Choose a corner or side of the street, or describe the spot.'));

function ratsProblem(pin: DraftPin) {
  if (!pin.signs.length) return at('signs', 'Choose at least one rodent sign.');
  const missing = signsMissingLevel(pin.signs, pin.signLevels);
  if (missing.length) return at('signs', `Choose a level for ${missing.join(', ')}.`);
  return isToTreat(pin) ? spotProblem(pin) : null;
}

function pesticideOnlyProblem(pin: DraftPin, now: number) {
  const used = pesticideProblem(pin.pesticides);
  if (used) return at(pin.pesticides.length ? 'pesticideUsed' : 'pesticides', used);
  if (!isBackdated(pin)) return null;
  if (!appliedOnDay(pin)) return at('appliedAt', 'Enter the time it was applied.');
  return Date.parse(pin.appliedAt) > now ? at('appliedAt', 'The time it was applied can’t be in the future.') : null;
}

function mosquitoProblem(pin: DraftPin, now: number) {
  if (!pin.waterSources.length) return at('waterSources', 'Choose the water source where mosquitoes were found.');
  if (pin.waterSources.includes('Other') && !pin.waterOther.trim()) return at('waterSources', 'Describe the water source.');
  if (!pin.lifeStages.length) return at('lifeStages', 'Choose the mosquito life stage.');
  if (isFailedBasin(pin) && spotProblem(pin)) return spotProblem(pin);
  if (!pin.mosquitoLevel) return at('mosquitoLevel', 'Choose how many mosquitoes there are.');
  if (!pin.pesticideApplied) return at('pesticideApplied', 'Say whether you applied pesticide.');
  if (pin.pesticideApplied === 'No') return null;
  const used = pesticideProblem(pin.pesticides);
  if (used) return at(pin.pesticides.length ? 'pesticideUsed' : 'pesticides', used);
  return isBackdated(pin) && Date.parse(pin.appliedAt || seenAt(pin)) > now ? at('appliedAt', 'The time the pesticide was applied can’t be in the future.') : null;
}

function roachProblem(pin: DraftPin) {
  if (!pin.roachPlaces.length) return at('roaches', 'Say where the cockroaches are.');
  return pin.roachPlaces.includes('Other') && !pin.roachOther.trim() ? at('roaches', 'Describe where the cockroaches are.') : null;
}

/** What still needs fixing before this pin can be sent. `waitingPhotos` counts photos kept on the phone until there's signal. */
export function pinProblemAt(pin: DraftPin, waitingPhotos = 0, now = Date.now()): PinProblem | null {
  if (!pin.pests.length && !pin.pesticideOnly) return at('pests', 'Choose what you are recording.');
  return whenProblem(pin, now)
    || (pin.pesticideOnly && pesticideOnlyProblem(pin, now))
    || (pin.pests.includes('Rats') && ratsProblem(pin))
    || (pin.pests.includes('Mosquitoes') && mosquitoProblem(pin, now))
    || (pin.pests.includes('Cockroaches') && roachProblem(pin))
    || (pin.pests.includes('Other pest') && !pin.otherPest.trim() && at('other', 'Say what the other pest was.'))
    || (isFailedBasin(pin) && !pin.photos.length && !waitingPhotos && !pin.photoSkipped && at('photos', 'Add a photo, or tick "Couldn’t take a photo".'))
    || null;
}

/** The same, as words only. */
export const pinProblem = (pin: DraftPin, waitingPhotos = 0, now = Date.now()) => pinProblemAt(pin, waitingPhotos, now)?.message ?? '';

const LOCATION_TYPES = ['Residential', 'Business', 'Park', 'Street / Sidewalk', 'Other'] as const;

export function pinPayload(pin: DraftPin, groupKey: string, complaintId?: string, place: Pick<OfflineActivityAreaPayload, 'locationRecordId' | 'newLocation'> = {}, waitingPhotos = 0): OfflineActivityAreaPayload {
  const [rats, mosquitoes, roaches] = [pin.pests.includes('Rats'), pin.pests.includes('Mosquitoes'), pin.pests.includes('Cockroaches')];
  const signs = rats ? pin.signs : [];
  const backdated = mosquitoes && isBackdated(pin) && !Number.isNaN(seenTime(pin));
  const applicationBackdated = pin.pesticideOnly && (
    pin.dateObserved !== localDay(Date.parse(pin.loggedAt))
    || Boolean(pin.appliedAt && Date.parse(pin.appliedAt) !== Date.parse(pin.loggedAt))
  );
  const activityTime = pin.pesticideOnly ? pin.appliedAt : pin.seenTime ? seenAt(pin) : '';
  const activityObservedAt = activityTime && !Number.isNaN(Date.parse(activityTime)) ? new Date(activityTime).toISOString() : undefined;
  const water = mosquitoes;
  const pesticide = pin.pesticideOnly || (mosquitoes && pin.pesticideApplied === 'Yes');
  return {
    complaintId: complaintId || undefined,
    groupKey,
    loggedAt: pin.loggedAt,
    // One day for the whole pin, whatever was seen.
    dateObserved: DAY.test(pin.dateObserved) ? pin.dateObserved : localDay(Date.parse(pin.loggedAt)),
    activityObservedAt,
    location: pinTitle(pin),
    crossStreet: pin.crossStreet || undefined,
    zipCode: pin.zipCode || undefined,
    locationType: LOCATION_TYPES.find(type => type === pin.locationType) ?? null,
    latitude: pin.latitude,
    longitude: pin.longitude,
    signsObserved: signs,
    signLevels: signs.length ? pickSignLevels(signs, pin.signLevels) as Record<string, ActivityLevelOption> : undefined,
    activityLevel: highestSignLevel(signs, pin.signLevels),
    pestsObserved: pin.pests,
    mosquitoReportType: mosquitoes ? (backdated ? 'Backdated report' : 'Field visit') : undefined,
    mosquitoObservedAt: backdated ? new Date(seenTime(pin)).toISOString() : mosquitoes ? pin.loggedAt : undefined,
    mosquitoStandingWater: mosquitoes ? 'Yes' : undefined,
    standingWaterSource: water ? joinPlaces(pin.waterSources, pin.waterOther) : undefined,
    mosquitoLifeStage: mosquitoes ? pin.lifeStages.filter(stage => stage !== 'Adults') : undefined,
    mosquitoLevel: (mosquitoes && pin.mosquitoLevel) || undefined,
    pesticides: pesticide ? pesticideRecords(pin.pesticides) : undefined,
    pesticideAppliedAt: pesticide && (applicationBackdated || backdated) && pin.appliedAt && !Number.isNaN(Date.parse(pin.appliedAt)) ? new Date(pin.appliedAt).toISOString() : undefined,
    cockroachLocation: roaches ? joinPlaces(pin.roachPlaces, pin.roachOther) : undefined,
    otherPest: pin.pests.includes('Other pest') ? pin.otherPest.trim() : undefined,
    // Baiting requests still carry these two.
    cockroachesInCatchBasin: roaches && pin.roachPlaces.includes('Catch basin'),
    mosquitoLarvaeInCatchBasin: water && pin.waterSources.includes('Catch basin') && pin.lifeStages.includes('Larvae'),
    foodAndGarbageSources: pin.foodAndGarbageSources || undefined,
    harborageSitesObserved: pin.harborageSitesObserved || undefined,
    details: pin.details || undefined,
    photos: pin.photos,
    // Without rats there is nothing for Pestec, so the pin doesn't wait for a supervisor.
    treatmentPoint: !rats ? 'None' : isTreatmentPoint(pin.treatmentPoint) ? pin.treatmentPoint : undefined,
    exactSpot: (needsSpot(pin) && sidesAndNote(pin.sides, pin.exactSpot)) || undefined,
    photoSkipped: (needsSpot(pin) && pin.photoSkipped && !pin.photos.length && !waitingPhotos) || undefined,
    ...place,
  };
}

/** Moves the answers of a pin started on the older form into the new ones. */
function carryOver(pin: DraftPin, saved: Record<string, unknown>) {
  const pests = new Set<DraftPest>(pin.pests);
  if (pin.signs.length || needsTreatment(pin.treatmentPoint)) pests.add('Rats');
  if (Array.isArray(saved.pests) && saved.pests.includes('Mice')) { pests.add('Other pest'); pin.otherPest = 'Mice'; }
  if (saved.cockroachesInCatchBasin === true) { pests.add('Cockroaches'); pin.roachPlaces = ['Catch basin']; }
  if (saved.mosquitoLarvaeInCatchBasin === true) { pests.add('Mosquitoes'); pin.standingWater = 'Yes'; pin.waterSources = ['Catch basin']; pin.lifeStages = ['Larvae']; }
  pin.pests = DRAFT_PESTS.filter(pest => pests.has(pest));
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
    for (const key of ['location', 'crossStreet', 'zipCode', 'locationType', 'foodAndGarbageSources', 'harborageSitesObserved', 'details', 'exactSpot', 'place', 'waterOther', 'appliedAt', 'roachOther', 'otherPest'] as const) {
      if (typeof saved[key] === 'string') pin[key] = saved[key];
    }
    if (typeof saved.dateObserved === 'string' && DAY.test(saved.dateObserved)) pin.dateObserved = saved.dateObserved;
    if (typeof saved.seenTime === 'string' && TIME.test(saved.seenTime)) pin.seenTime = saved.seenTime;
    // The older form asked mosquitoes "field visit or backdated report", with their own date and time.
    const oldSeen = saved.reportType === 'Backdated report' && typeof saved.seenAt === 'string' ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(saved.seenAt) : null;
    if (oldSeen) [, pin.dateObserved, pin.seenTime] = oldSeen as unknown as [string, string, string];
    pin.seenNow = saved.seenNow === true || (saved.seenNow === undefined && saved.reportType === 'Field visit');
    if (Array.isArray(saved.signs)) pin.signs = DRAFT_SIGNS.filter(sign => (saved.signs as unknown[]).includes(sign));
    pin.signLevels = pickSignLevels(pin.signs, parseSignLevels(saved.signLevels));
    const picked = <T extends string>(options: readonly T[], value: unknown) => options.filter(option => Array.isArray(value) && value.includes(option));
    const one = <T extends string>(options: readonly T[], value: unknown) => options.find(option => option === value) ?? '';
    pin.pests = picked(DRAFT_PESTS, saved.pests);
    pin.pesticideOnly = saved.pesticideOnly === true;
    pin.standingWater = one(STANDING_WATER, saved.standingWater);
    pin.atAddress = one(['Yes', 'No'] as const, saved.atAddress);
    pin.pesticides = readPesticides(saved);
    pin.waterSources = picked(WATER_SOURCES, saved.waterSources);
    pin.lifeStages = picked(LIFE_STAGES, saved.lifeStages);
    pin.mosquitoLevel = one(SIGN_LEVELS, saved.mosquitoLevel);
    pin.pesticideApplied = one(['Yes', 'No'] as const, saved.pesticideApplied);
    pin.roachPlaces = picked(ROACH_PLACES, saved.roachPlaces);
    // Older drafts hold a single `side`.
    pin.sides = picked(STREET_SIDES, saved.sides ?? [saved.side]);
    if (isTreatmentPoint(saved.treatmentPoint) || saved.treatmentPoint === NOT_SURE) pin.treatmentPoint = saved.treatmentPoint;
    pin.photoSkipped = saved.photoSkipped === true;
    if (!('waterSources' in saved)) carryOver(pin, saved);
    // A catch basin was a choice before. Pestec doesn't bait them, so the question is asked again.
    if (isOldPoint(pin.treatmentPoint)) pin.treatmentPoint = '';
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

/** Puts a removed pin back where it was, for Undo. The same list comes back when the pin is already there. */
export function putPinBack(pins: DraftPin[], pin: DraftPin, index: number): DraftPin[] {
  if (pins.some(item => item.id === pin.id)) return pins;
  const at = Math.min(Math.max(index, 0), pins.length);
  return [...pins.slice(0, at), pin, ...pins.slice(at)];
}

/** What Send says when a pin needs a fix: the first one by number, then how many others. */
export function sendProblemMessage(pinNumber: number, problem: string, others: number) {
  return `Pin ${pinNumber}: ${problem}${others ? ` ${others} more ${others === 1 ? 'pin needs' : 'pins need'} a fix.` : ''}`;
}

/** Keeps unsent pins on the phone. False when the phone is full or blocks storage, so the page can say they aren't kept. */
export function saveActivityDraft(store: Pick<Storage, 'setItem' | 'removeItem'>, key: string, draft: ActivityDraft): boolean {
  try {
    if (draft.pins.length) store.setItem(key, JSON.stringify(draft));
    else store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
