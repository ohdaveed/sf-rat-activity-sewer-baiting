import { z } from 'zod';
import { looksLikePucId } from '../../../rat-complaint-reports/src/lib/structure-ids';

// One schema for the page and the server, so both apply the same rules.
// To add a Pestec question: add the field in the database, then one entry here and one control in LocationCard.

export const FORM_VERSION = 2;
export { PESTEC_RESPONSE_TARGET_DAYS as RESPONSE_TARGET_DAYS } from '../../../rat-complaint-reports/src/lib/pestec-timing';
export const MAX_LOCATIONS = 25;
export const MAX_PHOTOS_PER_VISIT = 10;
export const MAX_TEXT = 2000;

export const VISIT_TYPES = ['Initial baiting', 'Pulse baiting', 'Recurrent', 'Inspection only', 'Other'] as const;
/** On a first visit no earlier bait is there, so nobody is asked how much of it was eaten. */
export const isFirstVisit = (visitType: string | null | undefined) => visitType === 'Initial baiting';
export const STRUCTURE_TYPES = ['Burrow', 'Catch basin', 'Sewer manhole', 'Other'] as const;
/** Pestec baits sewer manholes and tree well burrows. "Catch basin" is offered only on a card that already says it, from an older request or draft. */
export const structureChoices = (saved: string | null | undefined): ReadonlyArray<(typeof STRUCTURE_TYPES)[number]> => (saved === 'Catch basin' ? ['Catch basin', 'Sewer manhole', 'Burrow', 'Other'] : ['Sewer manhole', 'Burrow', 'Other']);
/** A new card starts with the last card's answer, but never with a catch basin from an older request. */
export const nextStructure = (last: string | null | undefined) => structureChoices(null).find(type => type === last) ?? null;
/** Pestec only treats burrows in tree wells. The stored value stays "Burrow", so use this only when showing it. */
export const STRUCTURE_LABELS = { Burrow: 'Tree well burrow' };
export const structureLabel = (structureType: string) => (structureType === 'Burrow' ? STRUCTURE_LABELS[structureType] : structureType);
/** A burrow has no lid, hardware or standing water, so those questions are skipped. */
export const isBurrow = (structureType: string | null | undefined) => structureType === 'Burrow';
export const TREATED = ['Baited', 'Not baited'] as const;
export const BAIT_UNITS = ['Each', 'Blocks', 'oz', 'lb'] as const;
/** "Each" is the invoice's unit. It is offered only on a card that already has it, so nobody has to choose between it and Blocks. */
export const baitUnitChoices = (current: string | null) => BAIT_UNITS.filter(unit => unit !== 'Each' || current === 'Each');
export const BAIT_EATEN = [
  'None eaten', '1-25%', '26-50%', '51-75%', '76-100%', 'All gone - station empty',
  'Not eaten - bait spoiled', 'Bait missing - station damaged or removed', 'Could not check',
] as const;
/** A burrow has no bait station, so these two are left off its card. */
const STATION_ANSWERS = new Set<string>(['All gone - station empty', 'Bait missing - station damaged or removed']);
export const baitEatenChoices = (structureType: string | null | undefined): ReadonlyArray<(typeof BAIT_EATEN)[number]> => (isBurrow(structureType) ? BAIT_EATEN.filter(answer => !STATION_ANSWERS.has(answer)) : BAIT_EATEN);
/** Bait Eaten answers that allow the amounts to be left blank. */
export const AMOUNTS_OPTIONAL = new Set<string>(['Could not check', 'Bait missing - station damaged or removed', 'Not eaten - bait spoiled']);
/** "Evidence of activity": the words on Pestec's log sheet first, then the form's earlier choices. "None" on the sheet is "None seen". */
export const EVIDENCE = [
  'None seen', 'Droppings', 'American cockroaches', 'Gnawing', 'Sightings', 'Mosquitoes', 'Moldy bait', 'No wire', 'Inaccessible', 'Not found',
  'Bait eaten', 'Rub marks', 'Live rodent', 'Dead rodent', 'Burrows', 'Other',
] as const;
/** Words in that column that say something about the visit, not that rodents or roaches were there. "None seen" can sit beside them. */
const NOT_A_SIGN = new Set<string>(['Mosquitoes', 'Moldy bait', 'No wire', 'Inaccessible', 'Not found']);
export const fitsNoneSeen = (item: (typeof EVIDENCE)[number]) => NOT_A_SIGN.has(item);
/** "Inaccessible" or "Not found" when either was picked. Such a place can't have been baited. */
export const unreachedWord = (evidence: readonly string[]) => evidence.find(item => item === 'Inaccessible' || item === 'Not found');
export const noneBesideSigns = (evidence: readonly string[]) => evidence.includes('None seen') && evidence.some(item => item !== 'None seen' && !NOT_A_SIGN.has(item));
/** A tree well burrow has no wire, and its card doesn't ask about mosquitoes. */
const SEWER_EVIDENCE = new Set<string>(['No wire', 'Mosquitoes']);
export const evidenceChoices = (structureType: string | null | undefined) => (isBurrow(structureType) ? EVIDENCE.filter(item => !SEWER_EVIDENCE.has(item)) : EVIDENCE);
export const OBSTRUCTION_TYPES = ['Parked vehicle', 'Paved or sealed over', 'Debris or trash', 'Lid stuck or rusted', 'Flooded or high water', 'Unsafe traffic', 'Other'] as const;
/** A burrow has no lid either. */
const LID_STUCK = 'Lid stuck or rusted';
export const obstructionChoices = (structureType: string | null | undefined): ReadonlyArray<(typeof OBSTRUCTION_TYPES)[number]> => (isBurrow(structureType) ? OBSTRUCTION_TYPES.filter(type => type !== LID_STUCK) : OBSTRUCTION_TYPES);
export const MISSING_HARDWARE = ['Wire', 'PVC bait station', 'None'] as const;
export const STANDING_WATER = ['Yes', 'No', 'Not checked'] as const;
export const MOSQUITOES_SEEN = ['None', 'Larvae', 'Adults', 'Larvae and adults'] as const;
export const MOSQUITO_LEVELS = ['Low', 'Moderate', 'High'] as const;
export const MOSQUITO_LEVEL_HELP: Record<(typeof MOSQUITO_LEVELS)[number], string> = {
  Low: 'A few larvae or one or two adults',
  Moderate: 'Larvae easy to spot, or several adults',
  High: 'Water surface thick with larvae, or a swarm',
};

export const SF_BOUNDS = { minLat: 37.70, maxLat: 37.84, minLng: -122.52, maxLng: -122.35 };
export const OTHER_PRODUCT = 'Other';

const text = (max = MAX_TEXT) => z.string().trim().max(max, { message: `Keep this under ${max} characters.` });
const optionalText = (max = MAX_TEXT) => text(max).optional().default('');
const amount = z.number({ message: 'Enter a number.' }).finite().min(0, { message: 'Use 0 or more.' }).max(100000).nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pick a date.' });
export const photoSchema = z.object({ url: z.string().url(), filename: z.string().trim().min(1).max(200) });
const userNote = (notes: string) => notes.replace(/^Spot from DPH: [^\n]*(?:\n|$)/, '').trim();

export const BLOCKED = "Couldn't get to it";
const ANOTHER_REASON = 'Another reason';
/** Why a place was not baited. Saved as the first words of its notes, so staff read it in every report and email. */
export const WHY_NOT = ['No activity found', BLOCKED, 'Already treated', ANOTHER_REASON] as const;
/** Pestec baits a tree well burrow only when it connects to the sewer (David, Dec 25, 2026). These two are on a burrow's card only. */
export const BURROW_REASONS = ["Doesn't connect to the sewer", 'Burrow not found'] as const;
export type WhyNot = (typeof WHY_NOT)[number] | (typeof BURROW_REASONS)[number];
export const whyNotChoices = (structureType: string | null | undefined): readonly WhyNot[] => (isBurrow(structureType) ? [...BURROW_REASONS, ...WHY_NOT] : WHY_NOT);
export const isBurrowReason = (reason: string | undefined) => BURROW_REASONS.some(item => item === reason);
export const reasonOf = (notes: string) => [...BURROW_REASONS, ...WHY_NOT].find(reason => notes === reason || notes.startsWith(`${reason}.`));

const locationAnswers = z.object({
  structureType: z.enum(STRUCTURE_TYPES, { message: 'Pick what you treated or checked.' }),
  location: text(300).min(1, { message: 'Enter where this structure is.' }),
  /** The node ID. */
  structureId: optionalText(100),
  pucId: optionalText(100),
  latitude: z.number({ message: 'Enter the latitude as a number.' }).finite().nullable(),
  longitude: z.number({ message: 'Enter the longitude as a number.' }).finite().nullable(),
  treated: z.enum(TREATED, { message: 'Say whether you baited it.' }),
  baitProduct: optionalText(120),
  baitProductOther: optionalText(120),
  baitPlaced: amount,
  baitConsumed: amount,
  baitUnit: z.enum(BAIT_UNITS).nullable(),
  baitEaten: z.enum(BAIT_EATEN).nullable(),
  evidence: z.array(z.enum(EVIDENCE)).max(EVIDENCE.length),
  obstructed: z.boolean({ message: 'Say whether it was obstructed.' }),
  obstructionTypes: z.array(z.enum(OBSTRUCTION_TYPES)).max(OBSTRUCTION_TYPES.length),
  obstructionNotes: optionalText(500),
  missingHardware: z.array(z.enum(MISSING_HARDWARE)).max(MISSING_HARDWARE.length),
  hardwareReplaced: z.boolean(),
  standingWater: z.enum(STANDING_WATER).nullable(),
  mosquitoesSeen: z.enum(MOSQUITOES_SEEN).nullable(),
  mosquitoLevel: z.enum(MOSQUITO_LEVELS).nullable(),
  photos: z.array(photoSchema).max(MAX_PHOTOS_PER_VISIT),
  notes: optionalText(),
});

type Issue = [field: string, message: string];
/** A card with questions still unanswered: what the page holds before Send. */
export type LocationAnswers = { [Field in keyof z.infer<typeof locationAnswers>]?: z.infer<typeof locationAnswers>[Field] | null };

const amountsNeeded = (row: LocationAnswers) => row.treated === 'Baited' && !isBurrow(row.structureType) && !(row.baitEaten && AMOUNTS_OPTIONAL.has(row.baitEaten));

/** The rules that need more than one answer on a card, whatever the visit type. */
function cardIssues(row: LocationAnswers): Issue[] {
  const issues: Issue[] = [];
  const issue = (field: string, message: string) => issues.push([field, message]);
  const [latitude, longitude, placed, consumed] = [row.latitude ?? null, row.longitude ?? null, row.baitPlaced ?? null, row.baitConsumed ?? null];
  if ((latitude === null) !== (longitude === null)) issue('latitude', 'Enter both latitude and longitude, or neither.');
  if (latitude !== null && longitude !== null) {
    const { minLat, maxLat, minLng, maxLng } = SF_BOUNDS;
    if (latitude < minLat || latitude > maxLat || longitude < minLng || longitude > maxLng) issue('latitude', 'This pin is outside San Francisco.');
  }
  if (row.treated === 'Baited') {
    if (!row.baitProduct) issue('baitProduct', 'Pick the bait product.');
    if (row.baitProduct === OTHER_PRODUCT && !row.baitProductOther) issue('baitProductOther', 'Type the product name.');
    if (amountsNeeded(row) && placed === null) issue('baitPlaced', 'Enter the bait placed.');
    if ((amountsNeeded(row) || placed !== null || consumed !== null) && !row.baitUnit) issue('baitUnit', 'Pick a unit.');
  }
  if (!row.standingWater && !isBurrow(row.structureType)) issue('standingWater', 'Answer the standing water question.');
  if (row.treated === 'Not baited') {
    const note = userNote(row.notes ?? '');
    if (!note) issue('notes', 'Say why it was not baited.');
    else if (note.replace(/\.$/, '') === ANOTHER_REASON) issue('notes', 'Say what the reason was.');
  }
  const blockedBy = row.obstructionTypes ?? [];
  if (row.obstructed && blockedBy.length === 0) issue('obstructionTypes', 'Pick at least one obstruction.');
  if (row.obstructed && blockedBy.includes('Other') && !row.obstructionNotes) issue('obstructionNotes', 'Describe the obstruction.');
  if (row.missingHardware?.includes('None') && row.missingHardware.length > 1) issue('missingHardware', '“None” cannot go with Wire or PVC.');
  if (noneBesideSigns(row.evidence ?? [])) issue('evidence', '“None seen” cannot go with other signs.');
  const unreached = unreachedWord(row.evidence ?? []);
  if (row.treated === 'Baited' && unreached) issue('evidence', `“${unreached}” cannot go with Baited.`);
  // Staff follow up from these two answers, so they can't say the opposite of the word picked above.
  if (row.evidence?.includes('Inaccessible') && row.obstructed === false) issue('obstructed', 'You picked “Inaccessible” above. Answer Yes, or take it out.');
  if (row.evidence?.includes('No wire') && !isBurrow(row.structureType) && !row.missingHardware?.includes('Wire')) issue('missingHardware', 'You picked “No wire” above. Pick Wire, or take it out.');
  if (row.evidence?.includes('Mosquitoes') && !isBurrow(row.structureType) && (!row.mosquitoesSeen || row.mosquitoesSeen === 'None')) issue('mosquitoesSeen', 'You picked “Mosquitoes” above. Pick which kind.');
  if (row.mosquitoesSeen && row.mosquitoesSeen !== 'None' && !row.mosquitoLevel) issue('mosquitoLevel', 'Pick how many mosquitoes.');
  return issues;
}

/** What only a visit after the first is asked: how much of the bait left last time was eaten. */
function eatenIssues(row: LocationAnswers, visitType: string | null | undefined): Issue[] {
  if (row.treated !== 'Baited' || isBurrow(row.structureType) || isFirstVisit(visitType)) return [];
  return [
    ...(row.baitEaten ? [] : [['baitEaten', 'Pick how much bait was eaten.'] satisfies Issue]),
    ...(amountsNeeded(row) && (row.baitConsumed ?? null) === null ? [['baitConsumed', 'Enter the bait consumed.'] satisfies Issue] : []),
  ];
}

/**
 * Asked by the page only. In the shared schema, the server would refuse a report from a page opened before these were
 * asked, and older visits would stop parsing.
 */
const pageOnlyIssues = (row: LocationAnswers): Issue[] => isBurrow(row.structureType) ? [] : [
  ...(looksLikePucId(row.structureId) ? [['structureId', 'This looks like a PUC ID. Move it to the PUC ID box.'] satisfies Issue] : []),
  ...(row.standingWater === 'Yes' && !row.mosquitoesSeen ? [['mosquitoesSeen', 'Pick what mosquitoes you saw, or None.'] satisfies Issue] : []),
];

/**
 * Every rule a card has to pass besides its plain answers. The page runs this on every card: zod skips these checks
 * while a question is blank, and Send would show the card's problems in two rounds.
 */
export const locationIssues = (row: LocationAnswers, visitType: string | null | undefined): Issue[] => [...cardIssues(row), ...eatenIssues(row, visitType), ...pageOnlyIssues(row)];

export const locationSchema = locationAnswers.superRefine((row, ctx) => {
  for (const [field, message] of cardIssues(row)) ctx.addIssue({ code: 'custom', path: [field], message });
});

export const visitSchema = z.object({
  visitType: z.enum(VISIT_TYPES, { message: 'Pick the visit type.' }),
  // One date: the day Pestec baited (or visited) the sewer. DPH counts it as the response date.
  dateResponded: isoDate,
  pestecTechnician: text(120).min(1, { message: 'Enter your name.' }),
  overallNotes: optionalText(),
  photos: z.array(photoSchema).max(MAX_PHOTOS_PER_VISIT),
});

export const submissionSchema = z.object({
  visit: visitSchema,
  locations: z.array(locationSchema).min(1, 'Add at least one sewer manhole or tree well burrow.').max(MAX_LOCATIONS),
}).superRefine((value, ctx) => {
  value.locations.forEach((row, index) => {
    for (const [field, message] of eatenIssues(row, value.visit.visitType)) ctx.addIssue({ code: 'custom', path: ['locations', index, field], message });
  });
  const photoCount = value.visit.photos.length + value.locations.reduce((sum, row) => sum + row.photos.length, 0);
  if (photoCount > MAX_PHOTOS_PER_VISIT) {
    ctx.addIssue({ code: 'custom', path: ['visit', 'photos'], message: `Up to ${MAX_PHOTOS_PER_VISIT} photos per visit.` });
  }
});

export const linkSchema = z.object({
  requestId: z.string().min(1).max(64),
  v: z.coerce.number().int().min(1).max(100000),
  exp: z.coerce.number().int().min(0),
  sig: z.string().regex(/^[0-9a-f]{64}$/),
});

export type LinkParams = z.infer<typeof linkSchema>;
export type LocationInput = z.input<typeof locationSchema>;
export type VisitInput = z.input<typeof visitSchema>;
export type Submission = z.infer<typeof submissionSchema>;

export const emptyLocation = (seed?: Partial<LocationInput>): LocationInput => ({
  structureType: 'Sewer manhole',
  location: '',
  structureId: '',
  pucId: '',
  latitude: null,
  longitude: null,
  treated: 'Baited',
  baitProduct: '',
  baitProductOther: '',
  baitPlaced: null,
  baitConsumed: null,
  baitUnit: null,
  baitEaten: null,
  evidence: [],
  obstructed: false,
  obstructionTypes: [],
  obstructionNotes: '',
  missingHardware: [],
  hardwareReplaced: false,
  standingWater: null,
  mosquitoesSeen: null,
  mosquitoLevel: null,
  photos: [],
  notes: '',
  ...seed,
});

type HideableAnswers = Pick<LocationInput, 'structureId' | 'pucId' | 'baitProduct' | 'baitProductOther' | 'baitPlaced' | 'baitConsumed' | 'baitUnit' | 'baitEaten' | 'evidence' | 'obstructionTypes' | 'obstructionNotes' | 'missingHardware' | 'hardwareReplaced' | 'standingWater' | 'mosquitoesSeen' | 'mosquitoLevel'>
  // Null on the page until Pestec answers.
  & { structureType: LocationInput['structureType'] | null; treated: LocationInput['treated'] | null; obstructed: boolean | null };

/**
 * Clears answers to questions the card no longer shows, such as the bait amounts after "Not baited".
 * Left in, they could block Send with nothing marked red, or report something Pestec took back.
 */
export function dropHiddenAnswers<T extends HideableAnswers>(row: T, visitType?: string | null): T {
  const next = { ...row };
  if (next.treated !== 'Baited') Object.assign(next, { baitProduct: '', baitPlaced: null, baitConsumed: null, baitUnit: null, baitEaten: null });
  if (isFirstVisit(visitType)) Object.assign(next, { baitConsumed: null, baitEaten: null });
  if (isBurrow(next.structureType) && next.baitEaten && STATION_ANSWERS.has(next.baitEaten)) next.baitEaten = null;
  if (isBurrow(next.structureType)) next.evidence = next.evidence.filter(item => !SEWER_EVIDENCE.has(item));
  if (isBurrow(next.structureType)) next.obstructionTypes = next.obstructionTypes.filter(type => type !== LID_STUCK);
  if (next.baitProduct !== OTHER_PRODUCT) next.baitProductOther = '';
  if (!next.obstructed) Object.assign(next, { obstructionTypes: [], obstructionNotes: '' });
  if (isBurrow(next.structureType)) Object.assign(next, { structureId: '', pucId: '', missingHardware: [], standingWater: null, mosquitoesSeen: null });
  if (!next.missingHardware.some(item => item !== 'None')) next.hardwareReplaced = false;
  if (!mosquitoFound(next)) next.mosquitoLevel = null;
  return next;
}

/** The first day a visit can be dated. Not the sent date: that moves each time DPH sends the request again. */
export function earliestVisitDay(request: { createdAt?: string | Date | null; sentToPestecAt?: string | Date | null }) {
  return [request.createdAt, request.sentToPestecAt].flatMap(at => (at ? [sfToday(new Date(at))] : [])).sort()[0] ?? '';
}

const SPOT_PREFIX = 'Spot from DPH: ';
/** DPH's exact spot goes on the first line of the notes, so staff can tell two places at one address apart. */
export const notesWithSpot = (exactSpot: string | undefined, notes: string | undefined) => [exactSpot ? SPOT_PREFIX + exactSpot : '', (notes ?? '').trim()].filter(Boolean).join('\n');
export function splitSpot(saved: string) {
  if (!saved.startsWith(SPOT_PREFIX)) return { exactSpot: '', notes: saved };
  const [first = '', ...rest] = saved.split('\n');
  return { exactSpot: first.slice(SPOT_PREFIX.length).trim(), notes: rest.join('\n') };
}

export const mosquitoFound = (row: { mosquitoesSeen?: string | null }) => Boolean(row.mosquitoesSeen && row.mosquitoesSeen !== 'None');

/** Today's date in San Francisco as YYYY-MM-DD. */
export const sfToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export const sfDate = (iso: string) => sfToday(new Date(iso));
/** Adds whole days to a YYYY-MM-DD date. */
export const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** The days offered as one tap. Neither starts picked. Yesterday is left out when it is before DPH made the request. */
export const quickDays = (visitsFrom?: string, today = sfToday()): Record<string, string> => {
  const yesterday = addDays(today, -1);
  return { Today: today, ...(visitsFrom && yesterday < visitsFrom ? {} : { Yesterday: yesterday }) };
};

/** One card per place DPH asked to have treated. Activity from earlier requests is history, so it gets no card. */
export function structuresToTreat(spots: ReadonlyArray<{ treat: string; sentBefore: boolean; address: string; exactSpot?: string; latitude: number | null; longitude: number | null }>) {
  return spots
    .filter(spot => !spot.sentBefore)
    .flatMap(spot => {
      const structureType = STRUCTURE_TYPES.find(type => type === spot.treat);
      return structureType ? [{ structureType, location: spot.address.slice(0, 300), exactSpot: (spot.exactSpot ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), latitude: spot.latitude, longitude: spot.longitude }] : [];
    })
    .slice(0, MAX_LOCATIONS);
}

export type StructureToTreat = ReturnType<typeof structuresToTreat>[number];
export const structureKey = (item: StructureToTreat) => [item.structureType, item.location, item.latitude, item.longitude, item.exactSpot].join('|');

/** What DPH asked for since this phone's draft was saved. Repeats count, so a second burrow at one address isn't missed. */
export function structuresAddedSince(seen: readonly string[], structures: readonly StructureToTreat[]) {
  const left = [...seen];
  return structures.filter(item => {
    const at = left.indexOf(structureKey(item));
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

type RequestSource = {
  sourceType?: string | null; areaFeet?: number | null; locationOfSewer?: string | null; crossStreet?: string | null; zipCode?: string | null;
  latitude?: number | null; longitude?: number | null; exactSpot?: string | null; dateActivityObserved?: string | null;
};

/** A source DPH placed on the map, listed like a logged one so it gets a card. An area names no single place, so it isn't listed. */
export function placedSource(request: RequestSource) {
  if (!STRUCTURE_TYPES.some(type => type === request.sourceType)) return null;
  return {
    date: request.dateActivityObserved ? String(request.dateActivityObserved).slice(0, 10) : '',
    time: '',
    activity: 'Activity nearby',
    severity: '',
    treat: request.sourceType ?? '',
    exactSpot: request.exactSpot ?? '',
    sentBefore: false,
    latitude: request.latitude ?? null,
    longitude: request.longitude ?? null,
    address: [request.locationOfSewer, request.crossStreet ? `near ${request.crossStreet}` : '', request.zipCode].filter(Boolean).join(', '),
  };
}

/** What to do when DPH doesn't know which manhole is the source. The email says the same. */
export const areaInstruction = (request: RequestSource) => (request.sourceType === 'Area'
  ? `Check sewer manholes within ${request.areaFeet || 150} feet of ${request.crossStreet?.trim() || request.locationOfSewer?.trim() || 'the pin'}. Add a card for each one you check.`
  : '');
