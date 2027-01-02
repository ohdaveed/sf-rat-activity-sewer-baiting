import { dropHiddenAnswers, emptyLocation, locationIssues, notesWithSpot, OTHER_PRODUCT, splitSpot, structureLabel, submissionSchema, type LocationInput, type VisitInput } from './pestec-form';
import type { loadSentVisits } from './pestec.server';

/** A visit already sent to DPH, as the page loads it. */
export type SavedVisit = Awaited<ReturnType<typeof loadSentVisits>>[number];

// What the page edits. Numbers stay as typed text until submit, so "0." or "1.5" can be typed.
export type FormLocation = Omit<LocationInput, 'baitPlaced' | 'baitConsumed' | 'latitude' | 'longitude' | 'treated' | 'structureType' | 'obstructed'> & {
  key: string;
  /** Null when DPH didn't say what to treat and nobody has picked. A card added by hand copies the one before it. */
  structureType: LocationInput['structureType'] | null;
  /** Null until they answer, so a "No" is always something Pestec said. */
  obstructed: boolean | null;
  /** Null until they answer: a guess here would report bait nobody placed. */
  treated: LocationInput['treated'] | null;
  baitPlaced: string;
  baitConsumed: string;
  latitude: string;
  longitude: string;
  showMosquito: boolean;
  /** Where DPH says it is, such as "NE corner". Shown on the card, not typed. */
  exactSpot?: string;
};
export type FormVisit = Omit<VisitInput, 'visitType'> & { visitType: VisitInput['visitType'] | null };
export type FormState = { visit: FormVisit; locations: FormLocation[] };

export const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function newFormLocation(seed: Partial<FormLocation> = {}): FormLocation {
  const base = emptyLocation();
  return { ...base, structureType: null, treated: null, obstructed: null, key: newKey(), baitPlaced: '', baitConsumed: '', latitude: '', longitude: '', showMosquito: false, ...seed };
}

const toNumber = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : Number.NaN;
};

/** The mosquito questions show for standing water, or once someone says they saw adults. */
export const mosquitoShown = (row: Pick<FormLocation, 'standingWater' | 'showMosquito'>) => row.standingWater === 'Yes' || row.showMosquito;

/** Turns one chip on or off. An exclusive answer such as "None" and the others clear each other, except those that `fits` says can sit beside it. */
export function toggleChip<T extends string>(value: readonly T[], option: T, exclusive?: T, fits: (item: T) => boolean = () => false): T[] {
  if (value.includes(option)) return value.filter(item => item !== option);
  if (exclusive && option === exclusive) return [...value.filter(fits), option];
  return [...value.filter(item => item !== exclusive || fits(option)), option];
}

/** Some words in "Evidence of activity" also answer a question further down the card, so nobody has to say it twice. */
export function pickEvidence(row: Pick<FormLocation, 'evidence' | 'missingHardware' | 'mosquitoesSeen' | 'standingWater' | 'showMosquito'>, evidence: FormLocation['evidence']): Partial<FormLocation> {
  const added = (item: FormLocation['evidence'][number]) => evidence.includes(item) && !row.evidence.includes(item);
  const removed = (item: FormLocation['evidence'][number]) => !evidence.includes(item) && row.evidence.includes(item);
  const otherHardware = row.missingHardware.filter(item => item !== 'None' && item !== 'Wire');
  return {
    evidence,
    ...(added('No wire') ? { missingHardware: [...otherHardware, 'Wire' as const] } : removed('No wire') ? { missingHardware: otherHardware } : {}),
    ...(added('Inaccessible') ? { obstructed: true } : {}),
    // Opens "Mosquitoes seen?", which asks which kind.
    ...(added('Mosquitoes') ? { showMosquito: true } : removed('Mosquitoes') && !row.mosquitoesSeen ? { showMosquito: false } : {}),
  };
}

/** The shape the shared schema checks. Only answers still on screen are in it. */
export function toSubmission(state: FormState) {
  return {
    visit: state.visit,
    locations: state.locations.map(({ key: _key, showMosquito, exactSpot, baitPlaced, baitConsumed, latitude, longitude, ...row }) => dropHiddenAnswers({
      ...row,
      mosquitoesSeen: mosquitoShown({ standingWater: row.standingWater, showMosquito }) ? row.mosquitoesSeen : null,
      notes: notesWithSpot(exactSpot, row.notes),
      baitPlaced: toNumber(baitPlaced),
      baitConsumed: toNumber(baitConsumed),
      latitude: toNumber(latitude),
      longitude: toNumber(longitude),
    }, state.visit.visitType)),
  };
}

/** Fills the form from a visit DPH already has, so Pestec can correct it. */
export function stateFromVisit(visit: SavedVisit): FormState {
  // Every value came through this form or the CSV import, and the schema checks it again on Send.
  return {
    visit: { visitType: visit.visitType as VisitInput['visitType'], dateResponded: visit.dateResponded.slice(0, 10), pestecTechnician: visit.pestecTechnician, overallNotes: visit.overallNotes, photos: visit.photos.map(({ url, filename }) => ({ url, filename })) },
    locations: visit.locations.map(loc => {
      const other = loc.baitProduct.startsWith('Other: ');
      return newFormLocation({
        structureType: loc.structureType as FormLocation['structureType'], location: loc.location, structureId: loc.structureId, pucId: loc.pucId,
        latitude: loc.latitude === null ? '' : String(loc.latitude), longitude: loc.longitude === null ? '' : String(loc.longitude),
        treated: loc.treated as FormLocation['treated'],
        baitProduct: other ? OTHER_PRODUCT : loc.baitProduct, baitProductOther: other ? loc.baitProduct.slice('Other: '.length) : '',
        baitPlaced: loc.baitPlaced === null ? '' : String(loc.baitPlaced), baitConsumed: loc.baitConsumed === null ? '' : String(loc.baitConsumed),
        baitUnit: (loc.baitUnit || null) as FormLocation['baitUnit'], baitEaten: (loc.baitEaten || null) as FormLocation['baitEaten'],
        evidence: loc.evidence as FormLocation['evidence'], obstructed: loc.obstructed,
        obstructionTypes: loc.obstructionTypes as FormLocation['obstructionTypes'], obstructionNotes: loc.obstructionNotes,
        missingHardware: loc.missingHardware as FormLocation['missingHardware'], hardwareReplaced: loc.hardwareReplaced,
        standingWater: (loc.standingWater || null) as FormLocation['standingWater'], mosquitoesSeen: (loc.mosquitoesSeen || null) as FormLocation['mosquitoesSeen'],
        mosquitoLevel: (loc.mosquitoLevel || null) as FormLocation['mosquitoLevel'], showMosquito: loc.standingWater !== 'Yes' && (Boolean(loc.mosquitoesSeen) || loc.evidence.includes('Mosquitoes')),
        photos: loc.photos.map(({ url, filename }) => ({ url, filename })), ...splitSpot(loc.notes),
      });
    }),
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

/**
 * Everything Send would refuse, in one go. While a card still has a plain question blank, zod leaves out the rules
 * that compare its answers, so they are added here. Without this, fixing the marked answers brought up a second set.
 */
export function submissionErrors(submission: ReturnType<typeof toSubmission>): Record<string, string> {
  const checked = submissionSchema.safeParse(submission);
  const map = checked.success ? {} : errorMap(checked.error.issues);
  submission.locations.forEach((row, index) => {
    for (const [field, message] of locationIssues(row, submission.visit.visitType)) map[`locations.${index}.${field}`] ??= message;
  });
  return map;
}

/** Puts a removed card back where it was, for Undo. The same list comes back when it is already there or the report is full. */
export function putBack<T extends { key: string }>(cards: T[], card: T, index: number, max: number): T[] {
  if (cards.length >= max || cards.some(item => item.key === card.key)) return cards;
  const at = Math.min(Math.max(index, 0), cards.length);
  return [...cards.slice(0, at), card, ...cards.slice(at)];
}

/**
 * True for each card Send would accept as it is. Not a count of what is left:
 * answering one question can open more, so a count would go up as the card is filled in.
 */
export function cardsDone(state: FormState): boolean[] {
  const problems = Object.keys(submissionErrors(toSubmission(state)));
  return state.locations.map((_, index) => !problems.some(key => key.startsWith(`locations.${index}.`)));
}

export const fixMessage = (count: number) => (count === 1 ? '1 answer needs a fix. It is marked in red.' : `${count} answers need a fix. They are marked in red.`);

/** One line for the thank-you screen, so Pestec can see the report matches the visit. */
export function doneSummary(locations: ReadonlyArray<{ treated?: string | null }>) {
  return `${locations.length} ${locations.length === 1 ? 'location' : 'locations'}, ${locations.filter(row => row.treated === 'Baited').length} baited`;
}

/** For the line by the Send button, so Pestec can see what is left before sending. */
export const progressLine = (done: readonly boolean[]) => `${done.filter(Boolean).length} of ${done.length} ${done.length === 1 ? 'location' : 'locations'} done`;

/** The report as plain text, for Pestec's own records. */
export function reportSummary({ visit, locations }: FormState, request: { requestNumber: string; location: string }) {
  const amount = (word: string, value: string, unit: string | null) => (value.trim() ? `${word} ${value.trim()} ${unit ?? ''}`.trim() : '');
  const places = locations.map((row, index) => {
    const details = row.treated === 'Baited'
      ? [row.baitProduct === OTHER_PRODUCT ? row.baitProductOther : row.baitProduct, amount('placed', row.baitPlaced, row.baitUnit), amount('consumed', row.baitConsumed, row.baitUnit)].filter(Boolean).join(', ')
      : (row.notes ?? '').trim();
    return `${index + 1}. ${row.structureType ? structureLabel(row.structureType) : 'Structure'}, ${row.location}: ${row.treated}${details ? `. ${details}` : ''}`;
  });
  return [[request.requestNumber, request.location].filter(Boolean).join(' · '), [visit.visitType, visit.dateResponded, visit.pestecTechnician].filter(Boolean).join(' · '), ...places].join('\n');
}
