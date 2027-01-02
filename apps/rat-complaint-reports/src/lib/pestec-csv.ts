// Header auto-matcher, field normalizers, and visit validator
// for Supervisor-only Pestec CSV/XLSX imports (zero external dependencies).
import { EVIDENCE, MISSING_HARDWARE, noneBesideSigns, unreachedWord } from '../../../pestec-treatment-report/src/lib/pestec-form';
import { looksLikePucId } from './structure-ids';

export const PESTEC_IMPORT_FIELD_KEYS = [
  'requestNumber',
  'dateResponded',
  'visitType',
  'pestecTechnician',
  'location',
  'structureType',
  'structureId',
  'pucId',
  'treated',
  'baitProduct',
  'baitPlaced',
  'baitConsumed',
  'baitUnit',
  'baitEaten',
  'obstructed',
  'obstructionTypes',
  'obstructionNotes',
  'evidenceOfActivity',
  'missingHardware',
  'hardwareReplaced',
  'standingWater',
  'mosquitoesSeen',
  'mosquitoLevel',
  'notes',
  'latitude',
  'longitude',
] as const;

export type PestecImportFieldKey = (typeof PESTEC_IMPORT_FIELD_KEYS)[number];
export type PestecColumnTarget = PestecImportFieldKey | 'ignore' | 'pii_blocked';

export const PESTEC_IMPORT_FIELD_LABELS: Record<PestecImportFieldKey, string> = {
  requestNumber: 'Request Number (required)',
  dateResponded: 'Date Responded (required)',
  visitType: 'Visit Type',
  pestecTechnician: 'Pestec Technician',
  location: 'Location (required)',
  structureType: 'Structure Type',
  structureId: 'Node ID',
  pucId: 'PUC ID',
  treated: 'Treated',
  baitProduct: 'Bait Product',
  baitPlaced: 'Bait Placed',
  baitConsumed: 'Bait Consumed',
  baitUnit: 'Bait Unit',
  baitEaten: 'Bait Eaten',
  obstructed: 'Obstructed',
  obstructionTypes: 'Obstruction Types',
  obstructionNotes: 'Obstruction Notes',
  evidenceOfActivity: 'Evidence of Activity',
  missingHardware: 'Missing Hardware',
  hardwareReplaced: 'Hardware Replaced',
  standingWater: 'Standing Water',
  mosquitoesSeen: 'Mosquitoes Seen',
  mosquitoLevel: 'Mosquito Level',
  notes: 'Notes',
  latitude: 'Latitude',
  longitude: 'Longitude',
};

export const PESTEC_VISIT_TYPES = ['Initial baiting', 'Pulse baiting', 'Recurrent', 'Inspection only', 'Other'] as const;
export type PestecVisitType = (typeof PESTEC_VISIT_TYPES)[number];

export const PESTEC_STRUCTURE_TYPES = ['Burrow', 'Catch basin', 'Sewer manhole', 'Other'] as const;
export type PestecStructureType = (typeof PESTEC_STRUCTURE_TYPES)[number];

export const PESTEC_TREATED_VALUES = ['Baited', 'Not baited'] as const;
export type PestecTreatedValue = (typeof PESTEC_TREATED_VALUES)[number];

export const PESTEC_BAIT_UNITS = ['Each', 'Blocks', 'oz', 'lb'] as const;
export type PestecBaitUnit = (typeof PESTEC_BAIT_UNITS)[number];

export const PESTEC_REASON_NOT_BAITED_VALUES = ['Inaccessible', 'Not found'] as const;
export type PestecReasonNotBaited = (typeof PESTEC_REASON_NOT_BAITED_VALUES)[number];

export const PESTEC_BAIT_EATEN_VALUES = [
  'None eaten',
  '1-25%',
  '26-50%',
  '51-75%',
  '76-100%',
  'All gone - station empty',
  'Not eaten - bait spoiled',
  'Bait missing - station damaged or removed',
  'Could not check',
] as const;
export type PestecBaitEatenValue = (typeof PESTEC_BAIT_EATEN_VALUES)[number];

export const PESTEC_OBSTRUCTION_TYPES = [
  'Parked vehicle',
  'Paved or sealed over',
  'Debris or trash',
  'Lid stuck or rusted',
  'Flooded or high water',
  'Unsafe traffic',
  'Other',
] as const;
export type PestecObstructionType = (typeof PESTEC_OBSTRUCTION_TYPES)[number];

export const PESTEC_STANDING_WATER_VALUES = ['Yes', 'No', 'Not checked'] as const;
export type PestecStandingWaterValue = (typeof PESTEC_STANDING_WATER_VALUES)[number];

export const PESTEC_MOSQUITOES_SEEN_VALUES = ['None', 'Larvae', 'Adults', 'Larvae and adults'] as const;
export type PestecMosquitoesSeenValue = (typeof PESTEC_MOSQUITOES_SEEN_VALUES)[number];

export const PESTEC_MOSQUITO_LEVELS = ['Low', 'Moderate', 'High'] as const;
export type PestecMosquitoLevel = (typeof PESTEC_MOSQUITO_LEVELS)[number];

/** The choices on Pestec's own form. */
export const PESTEC_EVIDENCE_VALUES = EVIDENCE;
export type PestecEvidenceValue = (typeof EVIDENCE)[number];
export const PESTEC_MISSING_HARDWARE_VALUES = MISSING_HARDWARE;
export type PestecMissingHardwareValue = (typeof MISSING_HARDWARE)[number];

/** What the server takes. The preview checks these too, so one visit over a limit can't fail the visits sent with it. */
export const MAX_VISIT_LOCATIONS = 200;
export const MAX_BATCH_VISITS = 20;
export const MAX_BAIT_AMOUNT = 100_000;
const BATCH_LOCATIONS = 100;

/** Groups visits to send together. A big visit goes alone. */
export function batchVisits<T extends { locations: readonly unknown[] }>(visits: readonly T[]): T[][] {
  const batches: T[][] = [];
  let count = 0;
  for (const visit of visits) {
    const batch = batches.at(-1);
    if (batch && batch.length < MAX_BATCH_VISITS && count + visit.locations.length <= BATCH_LOCATIONS) {
      batch.push(visit);
      count += visit.locations.length;
    } else {
      batches.push([visit]);
      count = visit.locations.length;
    }
  }
  return batches;
}

export const SF_COORDINATE_BOUNDS = {
  minLat: 37.70,
  maxLat: 37.84,
  minLng: -122.52,
  maxLng: -122.35,
} as const;

export type NormalizedPestecLocationImport = {
  rowNumber: number;
  location: string;
  structureType: PestecStructureType;
  structureId: string;
  pucId: string;
  treated: PestecTreatedValue;
  baitProduct: string;
  baitPlaced: number | null;
  baitConsumed: number | null;
  baitUnit: PestecBaitUnit | null;
  /** "Undiluted Qty" on Pestec's invoice, for the bait placed. A spreadsheet doesn't have it. */
  undilutedOz?: number | null;
  baitEaten: PestecBaitEatenValue | null;
  reasonNotBaited?: PestecReasonNotBaited | null;
  obstructed: boolean;
  obstructionTypes: PestecObstructionType[];
  obstructionNotes: string;
  evidenceOfActivity: PestecEvidenceValue[];
  missingHardware: PestecMissingHardwareValue[];
  hardwareReplaced: boolean;
  standingWater: PestecStandingWaterValue;
  /** Null when the file doesn't say anyone looked. */
  mosquitoesSeen: PestecMosquitoesSeenValue | null;
  mosquitoLevel: PestecMosquitoLevel | null;
  /** Invoice-only evidence tracked separately from the treatment location row. */
  observedPests?: Array<'Mosquitoes' | 'Cockroaches'>;
  invoiceEvidence?: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
};

export type NormalizedPestecVisitImport = {
  submissionKey: string;
  requestNumber: string;
  dateResponded: string;
  visitType: PestecVisitType;
  pestecTechnician: string;
  overallNotes: string;
  locations: NormalizedPestecLocationImport[];
  rowNumbers: number[];
  invoiceBaitTotal?: number | null;
};

export type PestecImportProblemRow = {
  rowNumber: number;
  requestNumber: string;
  reasons: string[];
  rawRow: string[];
};

export type PestecValidationResult = {
  readyVisits: NormalizedPestecVisitImport[];
  skippedDuplicateVisits: NormalizedPestecVisitImport[];
  readyLocationCount: number;
  skippedLocationCount: number;
  problems: PestecImportProblemRow[];
  blankRowsIgnored: number;
};

function normHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const PII_BLOCKED_HEADERS = new Set<string>([
  'first name',
  'last name',
  'phone',
  'email',
  'complainant name',
  'complainant first name',
  'complainant last name',
  'complainant phone',
  'complainant email',
  'complainant address',
  'caller name',
  'caller phone',
  'caller email',
  'resident name',
  'resident phone',
  'resident email',
  'owner phone',
  'owner email',
  'owner address',
]);

export function isPestecPiiBlockedHeader(header: string): boolean {
  return PII_BLOCKED_HEADERS.has(normHeader(header));
}

const HEADER_ALIASES: Record<string, PestecImportFieldKey> = {
  'request number': 'requestNumber',
  'request no': 'requestNumber',
  'request num': 'requestNumber',
  'request': 'requestNumber',
  'sbr': 'requestNumber',
  'sbr number': 'requestNumber',
  'sbr no': 'requestNumber',
  'baiting request': 'requestNumber',
  'baiting request number': 'requestNumber',

  'date responded': 'dateResponded',
  'response date': 'dateResponded',
  'date baited': 'dateResponded',
  'baited date': 'dateResponded',
  'visit date': 'dateResponded',
  'service date': 'dateResponded',
  'treatment date': 'dateResponded',
  'date': 'dateResponded',

  'visit type': 'visitType',
  'service type': 'visitType',
  'treatment type': 'visitType',

  'pestec technician': 'pestecTechnician',
  'pestec tech': 'pestecTechnician',
  'technician': 'pestecTechnician',
  'tech': 'pestecTechnician',
  'tech name': 'pestecTechnician',
  'technician name': 'pestecTechnician',

  'location': 'location',
  'sewer location': 'location',
  'structure location': 'location',
  'address': 'location',
  'intersection': 'location',

  'structure type': 'structureType',
  'structure': 'structureType',

  'node id': 'structureId',
  'node': 'structureId',
  'dpw node id': 'structureId',
  'structure id': 'structureId',
  'manhole id': 'structureId',
  'basin id': 'structureId',

  'puc id': 'pucId',
  'mh puc id': 'pucId',
  'puc maximo asset id': 'pucId',
  'maximo asset id': 'pucId',
  'asset id': 'pucId',

  'treated': 'treated',
  'baited': 'treated',
  'treatment status': 'treated',

  'bait product': 'baitProduct',
  'product': 'baitProduct',
  'rodenticide': 'baitProduct',

  'bait placed': 'baitPlaced',
  'placed': 'baitPlaced',
  'amount placed': 'baitPlaced',

  'bait consumed': 'baitConsumed',
  'consumed': 'baitConsumed',
  'amount consumed': 'baitConsumed',

  'bait unit': 'baitUnit',
  'unit': 'baitUnit',
  'units': 'baitUnit',

  'bait eaten': 'baitEaten',
  'eaten': 'baitEaten',
  'bait take': 'baitEaten',
  'consumption band': 'baitEaten',

  'obstructed': 'obstructed',
  'blocked': 'obstructed',
  'is obstructed': 'obstructed',

  'obstruction types': 'obstructionTypes',
  'obstruction type': 'obstructionTypes',
  'obstruction': 'obstructionTypes',

  'obstruction notes': 'obstructionNotes',
  'obstruction note': 'obstructionNotes',
  'obstruction details': 'obstructionNotes',

  'evidence of activity': 'evidenceOfActivity',
  'evidence': 'evidenceOfActivity',
  'signs of activity': 'evidenceOfActivity',
  'signs observed': 'evidenceOfActivity',

  'missing hardware': 'missingHardware',
  'hardware missing': 'missingHardware',

  'hardware replaced': 'hardwareReplaced',
  'replaced hardware': 'hardwareReplaced',

  'standing water': 'standingWater',
  'water': 'standingWater',

  'mosquitoes seen': 'mosquitoesSeen',
  'mosquitoes': 'mosquitoesSeen',
  'mosquito seen': 'mosquitoesSeen',
  'mosquito': 'mosquitoesSeen',

  'mosquito level': 'mosquitoLevel',
  'mosquito amount': 'mosquitoLevel',
  'mosquito density': 'mosquitoLevel',

  'notes': 'notes',
  'note': 'notes',
  'comments': 'notes',
  'treatment notes': 'notes',
  'location notes': 'notes',

  'latitude': 'latitude',
  'lat': 'latitude',

  'longitude': 'longitude',
  'lng': 'longitude',
  'lon': 'longitude',
  'long': 'longitude',
};

/** Automatically maps spreadsheet headers to Pestec fields while blocking complainant PII columns. */
export function autoMapPestecHeaders(headers: string[]): PestecColumnTarget[] {
  const used = new Set<PestecImportFieldKey>();
  return headers.map(header => {
    if (isPestecPiiBlockedHeader(header)) return 'pii_blocked';
    const key = HEADER_ALIASES[normHeader(header)];
    if (key && !used.has(key)) {
      used.add(key);
      return key;
    }
    return 'ignore';
  });
}

export function cleanCellText(value: string): string {
  return value
    .replace(/_x000[dD]_\r?\n?/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
}

export function normalizeRequestNumber(raw: string): string {
  return cleanCellText(raw).toUpperCase().replace(/\s+/g, '');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Parses ISO, US slash/dash, timestamp, or Excel serial dates into YYYY-MM-DD (or null if invalid). */
export function normalizePestecDate(raw: string): string | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return null;

  // YYYY-MM-DD or YYYY/MM/DD (optionally with timestamp)
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? `${year}-${pad2(month)}-${pad2(day)}` : null;
  }

  // M/D/YYYY or M-D-YY
  const usMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})(?:\s+.*)?$/);
  if (usMatch) {
    const month = Number(usMatch[1]);
    const day = Number(usMatch[2]);
    let year = Number(usMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    return isValidCalendarDate(year, month, day) ? `${year}-${pad2(month)}-${pad2(day)}` : null;
  }

  // Excel serial date (days since 1899-12-30)
  if (/^\d{5}(?:\.\d+)?$/.test(cleaned)) {
    const serial = Math.floor(Number(cleaned));
    if (serial >= 36526 && serial <= 73050) {
      const ms = Date.UTC(1899, 11, 30) + serial * 86_400_000;
      const dt = new Date(ms);
      return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    }
  }

  return null;
}

export function normalizeVisitType(raw: string): PestecVisitType | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return 'Initial baiting';
  const low = cleaned.toLowerCase();
  if (low.includes('recurrent')) return 'Recurrent';
  if (low.includes('initial')) return 'Initial baiting';
  if (low.includes('pulse') || low.includes('follow')) return 'Pulse baiting';
  if (low.includes('inspect')) return 'Inspection only';
  if (low === 'other') return 'Other';
  return null;
}

export function normalizeStructureType(raw: string): PestecStructureType | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return 'Sewer manhole';
  const low = cleaned.toLowerCase();
  if (low.includes('burrow')) return 'Burrow';
  if (low.includes('manhole') || low.includes('vault') || low === 'mh' || low === 'sewer') return 'Sewer manhole';
  if (low.includes('catch') || low.includes('basin') || low === 'cb') return 'Catch basin';
  if (low === 'other') return 'Other';
  return null;
}

/** Null when the cell is blank and the rest of the row doesn't say, so a place is never counted as baited on a guess. */
export function normalizeTreated(raw: string, row: { visitType: PestecVisitType | null; baitPlaced: number | null; hasBaitDetails: boolean; obstructed: boolean }): PestecTreatedValue | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) {
    if (row.baitPlaced) return 'Baited';
    if (row.hasBaitDetails) return row.baitPlaced === null && row.visitType !== 'Inspection only' ? 'Baited' : null;
    return row.obstructed || row.visitType === 'Inspection only' ? 'Not baited' : null;
  }
  const low = cleaned.toLowerCase();
  if (['baited', 'treated', 'yes', 'y', 'true', '1'].includes(low)) return 'Baited';
  if (['not baited', 'not treated', 'unbaited', 'no', 'n', 'false', '0'].includes(low)) return 'Not baited';
  return null;
}

export function normalizeBaitUnit(raw: string): PestecBaitUnit | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return null;
  const low = cleaned.toLowerCase();
  if (low === 'each' || low === 'ea') return 'Each';
  if (low === 'block' || low === 'blocks' || low === 'blk') return 'Blocks';
  if (low === 'oz' || low === 'ounce' || low === 'ounces') return 'oz';
  if (low === 'lb' || low === 'lbs' || low === 'pound' || low === 'pounds') return 'lb';
  return null;
}

export function normalizeBaitEaten(raw: string): PestecBaitEatenValue | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return null;
  const low = cleaned.toLowerCase().replace(/[\u2013\u2014]/g, '-');
  for (const option of PESTEC_BAIT_EATEN_VALUES) {
    if (option.toLowerCase() === low) return option;
  }
  if (low === 'none' || low === '0%' || low === '0' || low === 'no take') return 'None eaten';
  if (low.includes('1-25') || low.includes('1 to 25')) return '1-25%';
  if (low.includes('26-50') || low.includes('26 to 50')) return '26-50%';
  if (low.includes('51-75') || low.includes('51 to 75')) return '51-75%';
  if (low.includes('76-100') || low.includes('76 to 100')) return '76-100%';
  if (low.includes('all gone') || low.includes('empty') || low === '100%') return 'All gone - station empty';
  if (low.includes('spoiled') || low.includes('mold')) return 'Not eaten - bait spoiled';
  if (low.includes('missing') || low.includes('damaged') || low.includes('removed')) return 'Bait missing - station damaged or removed';
  if (low.includes('could not check') || low.includes('unable')) return 'Could not check';
  return null;
}

export function normalizeBooleanFlag(raw: string): boolean | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return false;
  const low = cleaned.toLowerCase();
  if (['yes', 'y', 'true', '1', 'obstructed', 'blocked'].includes(low)) return true;
  if (['no', 'n', 'false', '0', 'none', 'clear'].includes(low)) return false;
  return null;
}

export function normalizeObstructionTypes(raw: string): PestecObstructionType[] {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return [];
  const parts = cleaned.split(/[;,|]+/).map(part => part.trim().toLowerCase()).filter(Boolean);
  const found = new Set<PestecObstructionType>();
  for (const part of parts) {
    if (part.includes('park') || part.includes('car') || part.includes('vehicle')) found.add('Parked vehicle');
    else if (part.includes('pav') || part.includes('seal') || part.includes('asphalt')) found.add('Paved or sealed over');
    else if (part.includes('debris') || part.includes('trash') || part.includes('dirt')) found.add('Debris or trash');
    else if (part.includes('lid') || part.includes('stuck') || part.includes('rust')) found.add('Lid stuck or rusted');
    else if (part.includes('flood') || part.includes('water')) found.add('Flooded or high water');
    else if (part.includes('traffic') || part.includes('unsafe')) found.add('Unsafe traffic');
    else found.add('Other');
  }
  return [...found];
}

const NOTHING = ['none', 'none seen', 'none missing', 'no', 'n', 'n/a', 'na', '0', 'false'];

/** Turns a list such as "wire, PVC" into the form's choices. Null when a part isn't one of them, or "none" sits beside another. */
function normalizeChoices<T extends string>(raw: string, none: T, words: ReadonlyArray<readonly [RegExp, T]>, clash = (found: readonly T[]) => found.includes(none) && found.length > 1): T[] | null {
  const cleaned = cleanCellText(raw).toLowerCase();
  if (!cleaned) return [];
  if (NOTHING.includes(cleaned)) return [none];
  const found = new Set<T>();
  for (const part of cleaned.split(/[;,|/&+\n]+|\band\b/).map(item => item.trim()).filter(Boolean)) {
    const choice = NOTHING.includes(part) ? none : words.find(([pattern]) => pattern.test(part))?.[1];
    if (!choice) return null;
    found.add(choice);
  }
  return clash([...found]) ? null : [...found];
}

export const normalizeEvidence = (raw: string) => normalizeChoices<PestecEvidenceValue>(raw, 'None seen', [
  [/^bait (?:eaten|take)/, 'Bait eaten'], [/^gnaw/, 'Gnawing'], [/^dropping/, 'Droppings'], [/^(?:rub|grease)/, 'Rub marks'],
  [/^live\b/, 'Live rodent'], [/^dead\b/, 'Dead rodent'], [/^burrow/, 'Burrows'], [/^other/, 'Other'],
  // The words on Pestec's log sheet.
  [/cockroach/, 'American cockroaches'], [/^sighting/, 'Sightings'], [/^mosquito/, 'Mosquitoes'], [/^mou?ldy/, 'Moldy bait'], [/^no wire/, 'No wire'],
  [/^inaccessible/, 'Inaccessible'], [/^not found/, 'Not found'],
], noneBesideSigns);

export const normalizeMissingHardware = (raw: string) => normalizeChoices<PestecMissingHardwareValue>(raw, 'None', [
  [/^(?:missing )?wire/, 'Wire'], [/^(?:missing )?(?:pvc|bait station)/, 'PVC bait station'],
]);

export function normalizeStandingWater(raw: string): PestecStandingWaterValue | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return 'Not checked';
  const low = cleaned.toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(low)) return 'Yes';
  if (['no', 'n', 'false', '0'].includes(low)) return 'No';
  if (['not checked', 'unchecked', 'n/a', 'na', 'unknown'].includes(low)) return 'Not checked';
  return null;
}

export function normalizeMosquitoesSeen(raw: string): PestecMosquitoesSeenValue | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return 'None';
  const low = cleaned.toLowerCase();
  if (['none', 'no', 'n', '0', 'false', 'none seen'].includes(low)) return 'None';
  const hasLarvae = low.includes('larva');
  const hasAdults = low.includes('adult');
  if ((hasLarvae && hasAdults) || low === 'both') return 'Larvae and adults';
  if (hasLarvae) return 'Larvae';
  if (hasAdults) return 'Adults';
  return null;
}

export function normalizeMosquitoLevel(raw: string): PestecMosquitoLevel | null {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return null;
  const low = cleaned.toLowerCase();
  if (low === 'low' || low === 'l') return 'Low';
  if (low === 'moderate' || low === 'med' || low === 'medium' || low === 'm') return 'Moderate';
  if (low === 'high' || low === 'h') return 'High';
  return null;
}

export function parseNonNegativeNumber(raw: string): { ok: true; value: number | null } | { ok: false } {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return { ok: true, value: null };
  // Strip optional trailing unit text like "4 blocks" -> "4". "1,000" or "1e3" is refused, not read as 1.
  const numericToken = cleaned.match(/^(-?\d+(?:\.\d+)?)(?![\d.,]|[eE][+-]?\d)/)?.[1];
  if (!numericToken) return { ok: false };
  // One number is saved, so "1 lb + 8 oz" or "1 lb (16oz)" is refused rather than cut short.
  if (/\d/.test(cleaned.slice(numericToken.length))) return { ok: false };
  const num = Number(numericToken);
  if (!Number.isFinite(num) || num < 0 || num > 100_000) return { ok: false };
  return { ok: true, value: num };
}

/** The unit written next to the amount. */
function inferUnitFromAmountText(raw: string): PestecBaitUnit | null {
  const word = cleanCellText(raw).toLowerCase().match(/(?<![a-z])(?:each|ea|blocks?|oz|ounces?|lbs?|pounds?)\b/)?.[0];
  if (!word) return null;
  if (word.startsWith('ea')) return 'Each';
  if (word.startsWith('block')) return 'Blocks';
  return word.startsWith('o') ? 'oz' : 'lb';
}

function parseCoordinate(raw: string): { ok: true; value: number | null } | { ok: false } {
  const cleaned = cleanCellText(raw);
  if (!cleaned) return { ok: true, value: null };
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return { ok: false };
  return { ok: true, value: num };
}

/** Deterministic 32-bit FNV-1a hash in hex (zero dependencies, identical in browser and Node/Bun). */
function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

type SavedAnswers = { [K in Exclude<keyof NormalizedPestecLocationImport, 'rowNumber'>]?: unknown };
/** Short codes for one location row: `place` is where it was, `puc` is the same by PUC ID (blank without one), `all` is every answer. No address leaves the server. */
export type RowCode = { place: string; puc: string; all: string };

/** The same row from a file and from the database gives the same codes. */
export function rowCode(row: SavedAnswers): RowCode {
  const text = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const number = (value: unknown) => (value === null || value === undefined || value === '' ? '' : String(Number(Number(value).toFixed(6))));
  const list = (value: unknown) => (Array.isArray(value) ? value.map(String).sort().join(',') : '');
  const spot = [text(row.location), text(row.structureType)];
  const place = [...spot, text(row.structureId) || text(row.pucId)];
  return {
    place: fnv1aHex(place.join('|')),
    puc: text(row.pucId) ? fnv1aHex([...spot, text(row.pucId)].join('|')) : '',
    all: fnv1aHex([
      ...place, text(row.treated), text(row.baitProduct), number(row.baitPlaced), number(row.baitConsumed), text(row.baitUnit), text(row.baitEaten),
      list(row.evidenceOfActivity), String(Boolean(row.obstructed)), list(row.obstructionTypes), text(row.obstructionNotes), list(row.missingHardware),
      String(Boolean(row.hardwareReplaced)), text(row.standingWater), text(row.mosquitoesSeen), text(row.mosquitoLevel), text(row.notes),
      number(row.latitude), number(row.longitude),
      // Only when there is one, so rows saved before these columns keep their code.
      ...(text(row.pucId) ? [text(row.pucId)] : []),
      ...(text(row.reasonNotBaited) ? [`reason:${text(row.reasonNotBaited)}`] : []),
      ...(number(row.undilutedOz) ? [`oz${number(row.undilutedOz)}`] : []),
    ].join('|')),
  };
}

/**
 * Sorts a visit's rows into ones already saved, new ones, and ones whose place is saved with other answers. That last kind
 * could be a correction or a second structure at the same address, so nobody guesses: the supervisor is told.
 */
export function compareWithSaved(rows: NormalizedPestecLocationImport[], saved: readonly RowCode[]) {
  const left = [...saved];
  const take = (matches: (code: RowCode) => boolean) => {
    const at = left.findIndex(matches);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  };
  const coded = rows.map(row => ({ row, code: rowCode(row) }));
  const unmatched = coded.filter(({ code }) => !take(item => item.all === code.all));
  const samePlace = unmatched.filter(({ code }) => take(item => item.place === code.place));
  // A manhole saved with only its PUC ID can come back with its node ID filled in, or the other way around.
  const samePuc = unmatched.filter(item => !samePlace.includes(item) && item.code.puc && take(code => code.puc === item.code.puc));
  const changed = unmatched.filter(item => samePlace.includes(item) || samePuc.includes(item));
  return { changed: changed.map(item => item.row), fresh: unmatched.filter(item => !changed.includes(item)).map(item => item.row) };
}

export const changedRowMessage = (row: Pick<NormalizedPestecLocationImport, 'location'>) =>
  `${row.location} is already saved for this visit with other answers. If this is a second structure there, give it a Node ID or PUC ID. A correction can't be imported.`;

/** Only recent sightings send a mosquito alert, so loading old records doesn't send a pile of late emails. */
export const MOSQUITO_ALERT_DAYS = 30;

export type SavedPestecVisit = { submissionKey: string; /** The note, and any mosquito alert, are done too. */ finished: boolean; rows: RowCode[] };

/** Deterministic submissionKey for a CSV-imported visit so re-uploading the same file never duplicates visits. */
export function buildPestecCsvSubmissionKey(parts: {
  requestNumber: string;
  dateResponded: string;
  visitType: string;
  pestecTechnician: string;
}): string {
  const req = normalizeRequestNumber(parts.requestNumber);
  const day = parts.dateResponded.trim();
  const typeSlug = parts.visitType.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const techNorm = parts.pestecTechnician.trim().toLowerCase().replace(/\s+/g, ' ');
  const fingerprint = `${req}|${day}|${typeSlug}|${techNorm}`;
  return `csv-${req}-${day}-${typeSlug}-${fnv1aHex(fingerprint)}`;
}

export function isBlankRow(row: string[]): boolean {
  return row.every(cell => cleanCellText(cell) === '');
}

export function validatePestecImportRows(params: {
  rows: string[][];
  mapping: PestecColumnTarget[];
  knownRequestNumbers: Iterable<string>;
  savedVisits: Iterable<SavedPestecVisit>;
  todayIso: string;
}): PestecValidationResult {
  const { rows, mapping, todayIso } = params;
  const knownRequests = new Set<string>();
  for (const num of params.knownRequestNumbers) {
    const norm = normalizeRequestNumber(num);
    if (norm) knownRequests.add(norm);
  }
  const savedVisits = new Map(Array.from(params.savedVisits, visit => [visit.submissionKey, visit]));

  const colIndex = new Map<PestecImportFieldKey, number>();
  mapping.forEach((target, idx) => {
    if (target !== 'ignore' && target !== 'pii_blocked' && !colIndex.has(target)) {
      colIndex.set(target, idx);
    }
  });

  const cellOf = (row: string[], field: PestecImportFieldKey): string => {
    const idx = colIndex.get(field);
    if (idx === undefined) return '';
    return cleanCellText(row[idx] ?? '');
  };

  let blankRowsIgnored = 0;
  const problems: PestecImportProblemRow[] = [];
  const grouped = new Map<string, NormalizedPestecVisitImport>();

  for (let i = 0; i < rows.length; i += 1) {
    const rawRow = rows[i] ?? [];
    const rowNumber = i + 2; // 1-based including header row
    if (isBlankRow(rawRow)) {
      blankRowsIgnored += 1;
      continue;
    }

    const reasons: string[] = [];
    const requestNumber = normalizeRequestNumber(cellOf(rawRow, 'requestNumber'));
    if (!requestNumber) {
      reasons.push('Missing Request Number');
    } else if (knownRequests.size > 0 && !knownRequests.has(requestNumber)) {
      reasons.push(`Unknown Request Number (${requestNumber}): no matching baiting request`);
    }

    const rawDate = cellOf(rawRow, 'dateResponded');
    const dateResponded = normalizePestecDate(rawDate);
    if (!rawDate) {
      reasons.push('Missing Date Responded');
    } else if (!dateResponded) {
      reasons.push(`Invalid Date Responded (${rawDate})`);
    } else if (todayIso && dateResponded > todayIso) {
      reasons.push(`Date Responded (${dateResponded}) is in the future`);
    }

    const rawVisitType = cellOf(rawRow, 'visitType');
    const visitType = normalizeVisitType(rawVisitType);
    if (!visitType) {
      reasons.push(`Unrecognized Visit Type (${rawVisitType})`);
    }

    const pestecTechnician = cellOf(rawRow, 'pestecTechnician') || 'Pestec (CSV import)';
    const location = cellOf(rawRow, 'location');
    if (!location) {
      reasons.push('Missing Location');
    }

    const rawStructureType = cellOf(rawRow, 'structureType');
    const structureType = normalizeStructureType(rawStructureType);
    if (!structureType) {
      reasons.push(`Unrecognized Structure Type (${rawStructureType})`);
    }

    const structureId = cellOf(rawRow, 'structureId').slice(0, 100);
    const pucId = cellOf(rawRow, 'pucId').slice(0, 100);
    if (looksLikePucId(structureId)) reasons.push(`Node ID (${structureId}) looks like a PUC ID. Move it to the PUC ID column`);

    const rawObstructed = cellOf(rawRow, 'obstructed');
    // On Pestec's log sheet, some words under "Evidence of activity" answer other columns too.
    const rawEvidence = cellOf(rawRow, 'evidenceOfActivity');
    const evidenceOfActivity = normalizeEvidence(rawEvidence);
    const obstructed = !rawObstructed && evidenceOfActivity?.includes('Inaccessible') ? true : normalizeBooleanFlag(rawObstructed);
    if (obstructed === null) {
      reasons.push(`Unrecognized Obstructed value (${rawObstructed})`);
    }
    if (obstructed === false && evidenceOfActivity?.includes('Inaccessible')) reasons.push('Evidence of Activity says Inaccessible, but Obstructed says No');

    const baitProduct = cellOf(rawRow, 'baitProduct').slice(0, 120);
    const rawBaitPlaced = cellOf(rawRow, 'baitPlaced');
    const rawBaitConsumed = cellOf(rawRow, 'baitConsumed');
    const placedRes = parseNonNegativeNumber(rawBaitPlaced);
    const consumedRes = parseNonNegativeNumber(rawBaitConsumed);
    if (!placedRes.ok) reasons.push(`Invalid Bait Placed (${rawBaitPlaced})`);
    if (!consumedRes.ok) reasons.push(`Invalid Bait Consumed (${rawBaitConsumed})`);

    const baitPlaced = placedRes.ok ? placedRes.value : null;
    const baitConsumed = consumedRes.ok ? consumedRes.value : null;
    if (Math.max(baitPlaced ?? 0, baitConsumed ?? 0) > MAX_BAIT_AMOUNT) reasons.push(`Bait amount is too large. The limit is ${MAX_BAIT_AMOUNT.toLocaleString('en-US')}`);

    const rawBaitUnit = cellOf(rawRow, 'baitUnit');
    let baitUnit = normalizeBaitUnit(rawBaitUnit);
    if (rawBaitUnit && !baitUnit) {
      reasons.push(`Unrecognized Bait Unit (${rawBaitUnit})`);
    }
    // One unit is saved for both amounts, so "4 lb" placed and "10 oz" consumed can't be one row.
    const units = [...new Set([baitUnit, inferUnitFromAmountText(rawBaitPlaced), inferUnitFromAmountText(rawBaitConsumed)].filter(unit => unit !== null))];
    if (units.length > 1) reasons.push(`Bait amounts use different units (${units.join(', ')}). Use one unit for the row`);
    baitUnit ??= units[0] ?? null;

    const rawBaitEaten = cellOf(rawRow, 'baitEaten');
    const baitEaten = normalizeBaitEaten(rawBaitEaten);
    if (rawBaitEaten && !baitEaten) {
      reasons.push(`Unrecognized Bait Eaten (${rawBaitEaten})`);
    }

    const hasBaitDetails = Boolean(baitProduct || baitPlaced !== null || baitConsumed !== null || baitEaten);
    const rawTreated = cellOf(rawRow, 'treated');
    const treated = normalizeTreated(rawTreated, { visitType, baitPlaced, hasBaitDetails, obstructed: Boolean(obstructed) });
    if (!treated) {
      reasons.push(rawTreated ? `Unrecognized Treated value (${rawTreated})` : 'Treated is blank. Enter Baited or Not baited');
    }
    const unreached = unreachedWord(evidenceOfActivity ?? []);
    if (treated === 'Baited' && unreached) reasons.push(`Evidence of Activity says ${unreached}, but the row has bait placed or says Baited`);

    if (!evidenceOfActivity) reasons.push(`Unrecognized Evidence of Activity (${rawEvidence})`);

    const rawMissingHardware = cellOf(rawRow, 'missingHardware');
    let missingHardware = normalizeMissingHardware(rawMissingHardware);
    if (!missingHardware) reasons.push(`Unrecognized Missing Hardware (${rawMissingHardware})`);
    if (missingHardware && evidenceOfActivity?.includes('No wire')) {
      if (missingHardware.includes('None')) reasons.push('Evidence of Activity says No wire, but Missing Hardware says None');
      else missingHardware = [...new Set([...missingHardware, 'Wire' as const])];
    }
    const hardwareIsMissing = Boolean(missingHardware?.some(item => item !== 'None'));

    const rawHardwareReplaced = cellOf(rawRow, 'hardwareReplaced');
    const hardwareReplaced = normalizeBooleanFlag(rawHardwareReplaced);
    if (hardwareReplaced === null) reasons.push(`Unrecognized Hardware Replaced value (${rawHardwareReplaced})`);
    if (hardwareReplaced && missingHardware && !hardwareIsMissing) reasons.push('Hardware Replaced is Yes, but Missing Hardware does not say what was missing');

    const rawStandingWater = cellOf(rawRow, 'standingWater');
    const standingWater = normalizeStandingWater(rawStandingWater);
    if (!standingWater) {
      reasons.push(`Unrecognized Standing Water (${rawStandingWater})`);
    }

    const rawMosquitoesSeen = cellOf(rawRow, 'mosquitoesSeen');
    const mosquitoesSeen = normalizeMosquitoesSeen(rawMosquitoesSeen);
    if (!mosquitoesSeen) {
      reasons.push(`Unrecognized Mosquitoes Seen (${rawMosquitoesSeen})`);
    }
    if (mosquitoesSeen === 'None' && evidenceOfActivity?.includes('Mosquitoes')) reasons.push('Evidence of Activity says Mosquitoes, but Mosquitoes Seen does not say which kind');

    const rawMosquitoLevel = cellOf(rawRow, 'mosquitoLevel');
    let mosquitoLevel = normalizeMosquitoLevel(rawMosquitoLevel);
    if (rawMosquitoLevel && !mosquitoLevel) {
      reasons.push(`Unrecognized Mosquito Level (${rawMosquitoLevel})`);
    }
    if (mosquitoesSeen && mosquitoesSeen !== 'None' && !mosquitoLevel) {
      mosquitoLevel = 'Low';
    }

    const rawLat = cellOf(rawRow, 'latitude');
    const rawLng = cellOf(rawRow, 'longitude');
    const latRes = parseCoordinate(rawLat);
    const lngRes = parseCoordinate(rawLng);
    if (!latRes.ok) reasons.push(`Invalid Latitude (${rawLat})`);
    if (!lngRes.ok) reasons.push(`Invalid Longitude (${rawLng})`);
    const latitude = latRes.ok ? latRes.value : null;
    const longitude = lngRes.ok ? lngRes.value : null;
    if ((latitude === null) !== (longitude === null)) {
      reasons.push('Provide both Latitude and Longitude, or leave both blank');
    } else if (latitude !== null && longitude !== null) {
      if (
        latitude < SF_COORDINATE_BOUNDS.minLat
        || latitude > SF_COORDINATE_BOUNDS.maxLat
        || longitude < SF_COORDINATE_BOUNDS.minLng
        || longitude > SF_COORDINATE_BOUNDS.maxLng
      ) {
        reasons.push(`Coordinates (${latitude}, ${longitude}) are outside San Francisco`);
      }
    }

    if (reasons.length > 0) {
      problems.push({ rowNumber, requestNumber, reasons, rawRow });
      continue;
    }

    const validVisitType = visitType as PestecVisitType;
    const validDate = dateResponded as string;
    const validStructureType = structureType as PestecStructureType;
    const validTreated = treated as PestecTreatedValue;
    const validStandingWater = standingWater as PestecStandingWaterValue;
    const validMosquitoesSeen = mosquitoesSeen as PestecMosquitoesSeenValue;
    const validObstructed = Boolean(obstructed);
    const obstructionTypes = validObstructed ? normalizeObstructionTypes(cellOf(rawRow, 'obstructionTypes')) : [];
    const notes = cellOf(rawRow, 'notes').slice(0, 2000);

    const submissionKey = buildPestecCsvSubmissionKey({
      requestNumber,
      dateResponded: validDate,
      visitType: validVisitType,
      pestecTechnician,
    });

    const locationEntry: NormalizedPestecLocationImport = {
      rowNumber,
      location: location.slice(0, 300),
      structureType: validStructureType,
      structureId,
      pucId,
      treated: validTreated,
      baitProduct: validTreated === 'Baited' ? baitProduct : '',
      baitPlaced: validTreated === 'Baited' ? baitPlaced : null,
      baitConsumed: validTreated === 'Baited' ? baitConsumed : null,
      baitUnit: validTreated === 'Baited' ? baitUnit : null,
      baitEaten: validTreated === 'Baited' ? baitEaten : null,
      reasonNotBaited: null,
      obstructed: validObstructed,
      obstructionTypes: validObstructed ? (obstructionTypes.length ? obstructionTypes : ['Other']) : [],
      obstructionNotes: validObstructed ? cellOf(rawRow, 'obstructionNotes').slice(0, 500) : '',
      evidenceOfActivity: evidenceOfActivity ?? [],
      missingHardware: missingHardware ?? [],
      hardwareReplaced: Boolean(hardwareReplaced),
      standingWater: validStandingWater,
      mosquitoesSeen: validMosquitoesSeen,
      mosquitoLevel: validMosquitoesSeen !== 'None' ? mosquitoLevel : null,
      notes,
      latitude,
      longitude,
    };

    const existingGroup = grouped.get(submissionKey);
    if (existingGroup) {
      existingGroup.locations.push(locationEntry);
      existingGroup.rowNumbers.push(rowNumber);
    } else {
      grouped.set(submissionKey, {
        submissionKey,
        requestNumber,
        dateResponded: validDate,
        visitType: validVisitType,
        pestecTechnician: pestecTechnician.slice(0, 120),
        overallNotes: '',
        locations: [locationEntry],
        rowNumbers: [rowNumber],
      });
    }
  }

  const readyVisits: NormalizedPestecVisitImport[] = [];
  const skippedDuplicateVisits: NormalizedPestecVisitImport[] = [];
  let readyLocationCount = 0;
  let skippedLocationCount = 0;

  for (const visit of grouped.values()) {
    const saved = savedVisits.get(visit.submissionKey);
    const { changed, fresh } = compareWithSaved(visit.locations, saved?.rows ?? []);
    for (const row of changed) {
      problems.push({ rowNumber: row.rowNumber, requestNumber: visit.requestNumber, reasons: [changedRowMessage(row)], rawRow: rows[row.rowNumber - 2] ?? [] });
    }
    const locations = visit.locations.filter(row => !changed.includes(row));
    if (!locations.length) continue;
    const total = (saved?.rows.length ?? 0) + fresh.length;
    if (fresh.length && total > MAX_VISIT_LOCATIONS) {
      for (const row of locations) {
        problems.push({ rowNumber: row.rowNumber, requestNumber: visit.requestNumber, reasons: [`This visit has ${total} locations. The limit is ${MAX_VISIT_LOCATIONS} for one visit`], rawRow: rows[row.rowNumber - 2] ?? [] });
      }
      continue;
    }
    const kept = { ...visit, locations, rowNumbers: locations.map(row => row.rowNumber) };
    readyLocationCount += fresh.length;
    skippedLocationCount += locations.length - fresh.length;
    if (saved?.finished && !fresh.length) skippedDuplicateVisits.push(kept);
    else readyVisits.push(kept);
  }
  problems.sort((a, b) => a.rowNumber - b.rowNumber);

  return {
    readyVisits,
    skippedDuplicateVisits,
    readyLocationCount,
    skippedLocationCount,
    problems,
    blankRowsIgnored,
  };
}

/** Neutralize spreadsheet formula injection and RFC-4180 quote any CSV cell. */
function safeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const safe = /^[=+\-@\t]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Builds a privacy-safe CSV download of rows that failed validation, excluding any PII-blocked columns. */
export function buildPestecProblemRowsCsv(
  headers: string[],
  mapping: PestecColumnTarget[],
  problems: PestecImportProblemRow[],
): string {
  const keptIndices: number[] = [];
  const outHeaders = ['Row Number', 'Validation Problems'];
  for (let i = 0; i < headers.length; i += 1) {
    if (mapping[i] === 'pii_blocked' || isPestecPiiBlockedHeader(headers[i] ?? '')) continue;
    keptIndices.push(i);
    outHeaders.push(headers[i] || `Column ${i + 1}`);
  }

  const lines = [outHeaders.map(safeCsvCell).join(',')];
  for (const problem of problems) {
    const values = [
      String(problem.rowNumber),
      problem.reasons.join('; '),
      ...keptIndices.map(idx => problem.rawRow[idx] ?? ''),
    ];
    lines.push(values.map(safeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
