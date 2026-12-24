import { parseCatchBasinNotes } from './baiting-logic';
// What technicians record about each pest. The questions for a pest show only once it is picked.

export const LIFE_STAGES = ['Egg raft', 'Larvae', 'Pupae', 'Adults'] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];
/** Any standing water can hold mosquitoes. */
export const WATER_SOURCES = ['Catch basin', 'PG&E vault', 'Drain', 'Bucket', 'Planter', 'Storage container', 'Tire', 'Fountain or pond', 'Other'] as const;
export type WaterSource = (typeof WATER_SOURCES)[number];
export const ROACH_PLACES = ['Catch basin', 'PG&E vault', 'Other'] as const;
export type RoachPlace = (typeof ROACH_PLACES)[number];
export const PESTICIDE_UNITS = ['oz', 'fl oz', 'lb', 'g', 'mL', 'Tablets', 'Briquets'] as const;
export type PesticideUnit = (typeof PESTICIDE_UNITS)[number];
export const REPORT_TYPES = ['Field visit', 'Backdated report'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export const STANDING_WATER = ['Yes', 'No', 'Not checked'] as const;
export type StandingWater = (typeof STANDING_WATER)[number];
/** Corners for an intersection, sides for the middle of a block. */
export const STREET_SIDES = ['NW corner', 'NE corner', 'SW corner', 'SE corner', 'North side', 'South side', 'East side', 'West side'] as const;
export type StreetSide = (typeof STREET_SIDES)[number];

/** The choices as one line, with the description after "Other". */
export const joinPlaces = (places: readonly string[], other: string) =>
  places.map(place => (place === 'Other' && other.trim() ? `Other: ${other.trim()}` : place)).join(', ');

/** Every corner or side picked, in the listed order, then the description. */
export const sidesAndNote = (sides: readonly StreetSide[], note: string) =>
  [...STREET_SIDES.filter(side => sides.includes(side)), note.trim()].filter(Boolean).join(', ');

export type PestDetails = {
  mosquitoReportType: string;
  mosquitoStandingWater: string;
  standingWaterSource: string;
  mosquitoLifeStage: readonly string[];
  mosquitoLevel: string;
  /** Every product applied, as one line. '' means none; null means it wasn't looked up, so nothing is said about it. */
  pesticide: string | null;
  cockroachLocation: string;
  otherPest: string;
};

/** "1 briquet", "2 briquets", "1.5 fl oz". PESTICIDE_LINE_SQL writes amounts the same way. */
export const amountText = (amount: number | null, unit: string) => {
  const word = unit === 'Briquets' || unit === 'Tablets' ? unit.toLowerCase() : unit;
  return [amount, amount === 1 && word !== unit ? word.slice(0, -1) : word].filter(Boolean).join(' ');
};

export const pesticideText = (used: ReadonlyArray<{ product: string; amount: number | null; unit: string }>) =>
  used.map(item => [item.product, amountText(item.amount, item.unit)].filter(Boolean).join(', ')).filter(Boolean).join('; ');

/** One line for each pest with something recorded. For staff only. */
export function pestDetails(item: PestDetails & { pests: readonly string[] }): string[] {
  return [
    // Records from before these questions existed have no life stage.
    item.mosquitoLifeStage.length && `Mosquitoes: ${[
      item.mosquitoLifeStage.join(', ').toLowerCase(), item.mosquitoLevel,
      item.standingWaterSource ? `Water in: ${item.standingWaterSource}` : item.mosquitoStandingWater && `Standing water: ${item.mosquitoStandingWater.toLowerCase()}`,
      item.pesticide ? `Pesticide applied: ${item.pesticide}` : item.pesticide === '' && 'No pesticide applied',
      item.mosquitoReportType === 'Backdated report' && item.mosquitoReportType,
    ].filter(Boolean).join(' · ')}`,
    item.cockroachLocation && `Cockroaches in: ${item.cockroachLocation}`,
    item.otherPest && `Other pest: ${item.otherPest}`,
  ].filter((line): line is string => Boolean(line));
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Reads the answers from a saved record or a query row. `otherNote` is Other Activity without the catch basin tags. */
export function readPestDetails(record: { [K in keyof Omit<PestDetails, 'otherPest'>]?: unknown }, pests: readonly string[], otherNote: string): PestDetails {
  const stages = record.mosquitoLifeStage;
  return {
    mosquitoReportType: text(record.mosquitoReportType),
    mosquitoStandingWater: text(record.mosquitoStandingWater),
    standingWaterSource: text(record.standingWaterSource),
    mosquitoLifeStage: Array.isArray(stages) ? stages.map(text).filter(Boolean) : [],
    mosquitoLevel: text(record.mosquitoLevel),
    pesticide: record.pesticide === undefined ? null : text(record.pesticide),
    cockroachLocation: text(record.cockroachLocation),
    otherPest: pests.includes('Other pest') ? otherNote : '',
  };
}

/** False when only other pests were reported. Older records may name no pest at all, and those were about rodents. */
export const hasRats = (pests: readonly string[], signs: readonly string[]) =>
  signs.length > 0 || !pests.length || pests.includes('Rats') || pests.includes('Mice');

/**
 * Mosquitoes, cockroaches or another pest, without rats. It can't start, join or support a baiting request, whatever was
 * marked to treat. Larvae in a catch basin go to Pestec as a treatment failure notice instead.
 */
export function isOtherPestsOnly(item: { pests: readonly string[]; signs: readonly string[]; otherActivity: string }) {
  // Phones with the older form saved a catch basin's larvae or cockroaches only as a tag.
  const tagged = parseCatchBasinNotes(item.otherActivity);
  return !hasRats([...item.pests, ...(tagged.mosquitoLarvaeInCatchBasin ? ['Mosquitoes'] : []), ...(tagged.cockroachesInCatchBasin ? ['Cockroaches'] : [])], item.signs);
}
