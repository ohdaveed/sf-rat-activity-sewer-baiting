import { encodeCatchBasinNotes, normalizePestsWithCatchBasin, parseCatchBasinNotes } from './baiting-logic';
import { sfTimeOn } from './activity-row';
import { BAITING_PESTS, type BaitingPest } from './baiting.types';
import { needsTreatment, treatmentPointText } from './locations';
import { isOtherPestsOnly } from './pest-details';
import type { PesticideCorrection } from './pesticide';
import type { SupportRef } from './source-request';
import { highestSignLevel, pickSignLevels, SIGN_LEVELS, signLabels, type SignLevel, type SignLevelMap } from './sign-levels';

/** sent: went to Pestec. in_request: on a request that hasn't been sent. unsent: on no request. */
export type ActivityState = 'unsent' | 'in_request' | 'sent';

export type ReviewPhoto = { url: string; filename: string };

/** One logged pin, as the supervisor reviews it. */
export type ReviewSpot = {
  id: string;
  groupKey: string;
  loggedAt: string;
  dateObserved: string;
  /** Seen before it was entered. Review marks it, so a supervisor knows the time shown is not when it was seen. */
  backdated: boolean;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  signs: string[];
  signLevels: SignLevelMap;
  activityLevel: string;
  pests: string[];
  /** What was recorded about mosquitoes, cockroaches or another pest. Staff only. */
  pestDetails: string[];
  otherActivity: string;
  foodAndGarbageSources: string;
  harborageSitesObserved: string;
  treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null;
  details: string;
  photos: ReviewPhoto[];
  /** Who logged it. */
  technicianId: string;
  technicianName: string;
  complaintIds: string[];
  complaintNumbers: string[];
  state: ActivityState;
  requestId: string;
  requestNumber: string;
  /** '' until the activity is filed under a location. */
  inspectionId: string;
  locationRecordId: string;
  /** Where Pestec should treat: '' means nobody has said yet. */
  treatmentPoint: string;
  /** Where the crew should look, such as "NW corner". Pestec sees it. */
  exactSpot: string;
  photoSkipped: boolean;
  noActivity: boolean;
  /** Old answers kept each time this was edited. Staff only. */
  edits: PesticideCorrection[];
  /** Requests this activity is evidence for. */
  supports: SupportRef[];
  /** Set when a supervisor marked it covered by a request that still stands. */
  coveredBy: SupportRef | null;
};

/** What Pestec would be missing at a place it should treat. Reports from before these were asked for can lack them. */
export function reportGaps(spot: Pick<ReviewSpot, 'treatmentPoint' | 'photos' | 'photoSkipped' | 'exactSpot'>): string {
  if (!needsTreatment(spot.treatmentPoint)) return '';
  const missing = [!spot.photos.length && !spot.photoSkipped && 'photo', !spot.exactSpot.trim() && 'exact spot'].filter(Boolean).join(', ');
  return [!spot.photos.length && spot.photoSkipped && 'No photo: couldn’t take one', missing && `Missing: ${missing}`].filter(Boolean).join('. ');
}

/** What Pestec treats can change until the activity is on a request: by whoever logged it, or a supervisor. Without rats there is nothing to treat. */
export const canChangeTreatment = (spot: Pick<ReviewSpot, 'state' | 'technicianId' | 'pests' | 'signs' | 'otherActivity' | 'treatmentPoint'>, user: { id: string; isSupervisor: boolean }) =>
  !isOtherPestsOnly(spot) && (user.isSupervisor ? spot.state !== 'sent' : spot.state === 'unsent' && spot.technicianId === user.id);

/** Signs, exact spot, note and photos can be corrected until the activity is on a request: by whoever logged it, or a supervisor. */
export const canEditActivity = (spot: Pick<ReviewSpot, 'state' | 'technicianId' | 'noActivity'>, user: { id: string; isSupervisor: boolean }) =>
  !spot.noActivity && spot.state === 'unsent' && (user.isSupervisor || spot.technicianId === user.id);

/** Where exactly mosquitoes were is part of the mosquito report, which keeps its own history. Older reports say it only with a tag. */
export const hasMosquitoes = (spot: Pick<ReviewSpot, 'pests' | 'otherActivity'>) =>
  spot.pests.includes('Mosquitoes') || parseCatchBasinNotes(spot.otherActivity).mosquitoLarvaeInCatchBasin;

/**
 * Activity a supervisor still has to decide on. "Nothing" for Pestec (say, a burrow on private property)
 * is already decided, and so is activity another request covers, so it doesn't bring a location onto Review by itself. It still shows there beside other activity.
 */
export const waitsForReview = (spot: Pick<ReviewSpot, 'state' | 'treatmentPoint' | 'coveredBy' | 'pests' | 'signs' | 'otherActivity'>) => !isOtherPestsOnly(spot) && spot.state === 'unsent' && !spot.coveredBy && spot.treatmentPoint !== 'None';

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

type SignedActivity = Pick<ReviewSpot, 'pests' | 'signs' | 'otherActivity' | 'treatmentPoint'>;

/**
 * What else changes with the signs. A first rat sign on a mosquito or cockroach report makes it rats too, and the form's
 * automatic "Nothing" to treat is cleared so a supervisor sees it in Review. Taking the last sign off undoes both.
 */
export function afterSignChange(saved: SignedActivity, signs: readonly string[]): { pests: string[]; treatmentPoint: string } {
  const others = saved.pests.filter(pest => pest !== 'Rats');
  const tagged = parseCatchBasinNotes(saved.otherActivity);
  const otherOnly = (others.length > 0 || tagged.mosquitoLarvaeInCatchBasin || tagged.cockroachesInCatchBasin) && !others.includes('Mice');
  const pests = !otherOnly ? saved.pests
    : signs.length ? (saved.pests.includes('Rats') ? saved.pests : [...saved.pests, 'Rats'])
      : saved.signs.length && saved.pests.includes('Rats') ? others : saved.pests;
  const was = isOtherPestsOnly(saved);
  const now = isOtherPestsOnly({ pests, signs, otherActivity: saved.otherActivity });
  if (was && !now && saved.treatmentPoint === 'None') return { pests, treatmentPoint: '' };
  return { pests, treatmentPoint: !was && now ? 'None' : saved.treatmentPoint };
}

/**
 * Whether an edit leaves rat activity without a sign. Mosquito or cockroach activity can drop an added rat sign,
 * and older activity saved before signs were asked for can keep having none.
 */
export function missingEditedSigns(
  saved: { noActivityObserved: boolean; groupKey: string; pests: readonly string[]; signs: readonly string[]; otherActivity: string },
  next: { pests: readonly string[]; signs: readonly string[] },
): boolean {
  if (saved.noActivityObserved || next.signs.length > 0) return false;
  if (isOtherPestsOnly({ pests: next.pests, signs: next.signs, otherActivity: saved.otherActivity })) return false;
  return saved.signs.length > 0 || (isRodentActivity(saved) && !isRodentActivity({ noActivityObserved: saved.noActivityObserved, groupKey: saved.groupKey, signs: next.signs, pests: next.pests }));
}

export function highestLevel(levels: readonly string[]): SignLevel | null {
  return [...SIGN_LEVELS].reverse().find(level => levels.includes(level)) ?? null;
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
    // Larvae go to Pestec in a treatment failure notice, never in a baiting request.
    mosquitoLarvaeInCatchBasin: false,
  };
  return {
    signs,
    signLevels,
    activityLevel: highestLevel([...spots.map(spot => spot.activityLevel), highestSignLevel(signs, signLevels) ?? '']),
    pests: normalizePestsWithCatchBasin(BAITING_PESTS.filter(pest => spots.some(spot => spot.pests.includes(pest))), catchBasin),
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

/**
 * The pests, signs, level and date on a request. With no activity at the source itself, they come from what
 * backs it. Nothing else about those places goes to Pestec.
 */
export function requestFindings(newSpots: readonly ReviewSpot[], supporting: readonly ReviewSpot[]): Pick<MergedActivity, 'pests' | 'signs' | 'signLevels' | 'activityLevel' | 'dateObserved'> {
  const { pests, signs, signLevels, activityLevel, dateObserved } = mergeSpots(newSpots.length ? newSpots : supporting);
  return { pests, signs, signLevels, activityLevel, dateObserved };
}

/** One pin on a Review card: "6:59 PM · Rats, Live Rodent (Moderate) · treat sewer manhole · 1 photo". */
export function pinParts(spot: ReviewSpot): { seen: string; treat: string; photos: string } {
  return {
    seen: [sfTimeOn(spot.dateObserved, spot.loggedAt), [...spot.pests, ...signLabels(spot.signs, spot.signLevels)].join(', ') || 'No sign recorded'].filter(Boolean).join(' · '),
    treat: spot.treatmentPoint === 'None' ? 'Nothing to treat' : spot.treatmentPoint ? `Treat ${treatmentPointText(spot.treatmentPoint)}` : 'Choose what to treat',
    photos: spot.photos.length ? `${spot.photos.length} photo${spot.photos.length === 1 ? '' : 's'}` : '',
  };
}
