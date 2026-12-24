import { PESTICIDE_UNITS, type PesticideUnit } from './pest-details';

// Pesticide technicians apply for mosquitoes. The state gets a report of every application.

/** Registration numbers include California's letter code, as the state report asks. */
export const PESTICIDES = {
  'FourStar Briquet': { registration: '83362-3-AA', unit: 'Briquets' },
  'CocoBear Oil': { registration: '8329-93-AA', unit: 'fl oz' },
} as const satisfies Record<string, { registration: string; unit: PesticideUnit }>;
type ListedPesticide = keyof typeof PESTICIDES;
export const PESTICIDE_CHOICES = [...(Object.keys(PESTICIDES) as ListedPesticide[]), 'Other'] as const;

/** One product as typed on the form. The name, registration number and unit are asked only for "Other". */
export type PesticideAnswer = { product: ListedPesticide | 'Other'; amount: string; name?: string; registration?: string; unit?: PesticideUnit };
export type PesticideRecord = { product: string; registration: string; amount: number; unit: PesticideUnit };

/** Supervisors' instruction: one briquet per catch basin, so one for each corner picked. The technician can change it. */
export const newPesticide = (product: PesticideAnswer['product'], waterSources: readonly string[], corners = 1): PesticideAnswer => ({
  product, amount: product === 'FourStar Briquet' && waterSources.length === 1 && waterSources[0] === 'Catch basin' ? String(Math.max(corners, 1)) : '',
});

const amountOf = (value: string) => (/^\d{1,5}(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0 ? Number(value) : null);

export function pesticideProblem(used: readonly PesticideAnswer[]): string {
  if (!used.length) return 'Choose the pesticide you applied.';
  for (const item of used) {
    const name = item.product === 'Other' ? item.name?.trim() : item.product;
    if (!name) return 'Enter the product name.';
    if (item.product === 'Other' && !item.registration?.trim()) return 'Enter the registration number from the label.';
    if (amountOf(item.amount) === null) return `Enter how much ${name} you applied, such as 1.5.`;
    if (item.product === 'Other' && !item.unit) return `Choose the unit for ${name}.`;
  }
  return '';
}

/** What to save. Leaves out anything `pesticideProblem` would refuse. */
export const pesticideRecords = (used: readonly PesticideAnswer[]): PesticideRecord[] => used.flatMap(item => {
  const amount = amountOf(item.amount);
  const details = item.product === 'Other'
    ? { product: item.name?.trim() ?? '', registration: item.registration?.trim() ?? '', unit: item.unit }
    : { product: item.product, ...PESTICIDES[item.product] };
  return amount && details.product && details.registration && details.unit
    ? [{ product: details.product, registration: details.registration, amount, unit: details.unit }]
    : [];
});

/** Reads the answers from a saved draft. Older drafts hold a single product without a registration number. */
export function readPesticides(saved: Record<string, unknown>): PesticideAnswer[] {
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const read = (raw: unknown): PesticideAnswer[] => {
    if (!raw || typeof raw !== 'object') return [];
    const item = raw as Record<string, unknown>;
    const product = PESTICIDE_CHOICES.find(choice => choice === item.product);
    if (!product) return [];
    const unit = PESTICIDE_UNITS.find(option => option === item.unit);
    return [{
      product, amount: text(item.amount),
      ...(text(item.name) && { name: text(item.name) }),
      ...(text(item.registration) && { registration: text(item.registration) }),
      ...(unit && { unit }),
    }];
  };
  if (Array.isArray(saved.pesticides)) {
    const used = saved.pesticides.flatMap(read);
    return used.filter((item, index) => used.findIndex(other => other.product === item.product) === index);
  }
  const old = text(saved.pesticideProduct);
  return old ? read({ product: 'Other', name: old === 'Other' ? saved.pesticideOther : old, amount: saved.pesticideAmount, unit: saved.pesticideUnit }) : [];
}

/**
 * Pestec treats public catch basins monthly, so larvae or pupae in one mean the treatment failed.
 * `waterSource` is the saved line, where a description can follow "Other: ".
 */
export const isTreatmentFailure = (waterSource: string, lifeStages: readonly string[]) =>
  waterSource.split('Other: ')[0].split(', ').includes('Catch basin') && lifeStages.some(stage => stage === 'Larvae' || stage === 'Pupae');

export type SavedPesticide = { product: string; registration: string; amount: number | null; unit: string; mistake: boolean };
/** One change to a saved application. The state's records have to show what was changed and why. */
/** Pesticide corrections always give a reason. Mosquito ones no longer ask for it, but older ones have it. */
export type PesticideCorrection = { was: string; now: string; reason?: string; by: string; at: string };

const savedLine = (item: SavedPesticide) => (item.mistake
  ? 'Entered by mistake'
  : `${item.product} (${item.registration || 'no registration number'}), ${[item.amount, item.unit].filter(Boolean).join(' ')}`);

/** The history with this change added, or null when nothing changed. */
export function correctPesticide(saved: SavedPesticide, next: SavedPesticide, history: readonly PesticideCorrection[], by: { name: string; at: string; reason: string }): PesticideCorrection[] | null {
  const [was, now] = [savedLine(saved), savedLine(next)];
  return was === now ? null : [...history, { was, now, reason: by.reason.trim(), by: by.name, at: by.at }];
}

/** A saved application as the form's answer. Anything that doesn't match the list opens as "Other", with its own details. */
export function pesticideAnswer(saved: Omit<SavedPesticide, 'mistake'>): PesticideAnswer {
  const amount = saved.amount === null ? '' : String(saved.amount);
  const listed = PESTICIDE_CHOICES.find(choice => choice === saved.product);
  if (listed && listed !== 'Other' && PESTICIDES[listed].unit === saved.unit && PESTICIDES[listed].registration === saved.registration) return { product: listed, amount };
  const unit = PESTICIDE_UNITS.find(option => option === saved.unit);
  return { product: 'Other', name: saved.product, ...(saved.registration && { registration: saved.registration }), amount, ...(unit && { unit }) };
}

export function readCorrections(raw: unknown): PesticideCorrection[] {
  if (typeof raw !== 'string' || !raw) return [];
  const value: unknown = JSON.parse(raw);
  return Array.isArray(value) ? value as PesticideCorrection[] : [];
}

/** The state's Pesticide Use Report (PUR). Staff enter each application there by hand, then mark it here. */
export type PurRecord = { id: string; mistake: boolean; corrections: readonly PesticideCorrection[]; purAddedAt: string; purAddedBy: string };

const correctedSincePur = (item: PurRecord) => {
  const changed = item.corrections.at(-1)?.at;
  return Boolean(item.purAddedAt && changed && Date.parse(changed) > Date.parse(item.purAddedAt));
};

/** Whether PUR is missing this application or has its old details. A mistake only matters once PUR has it. */
export const isPurDue = (item: PurRecord) => (item.mistake ? correctedSincePur(item) : !item.purAddedAt || correctedSincePur(item));

/** Where one report's pesticide stands. Null when there is nothing for PUR. */
export function purStatus(items: readonly PurRecord[]): { state: 'due' | 'corrected' | 'added'; at: string; by: string } | null {
  const added = items.filter(item => item.purAddedAt).sort((a, b) => Date.parse(b.purAddedAt) - Date.parse(a.purAddedAt));
  const last = { at: added[0]?.purAddedAt ?? '', by: added[0]?.purAddedBy ?? '' };
  if (added.some(correctedSincePur)) return { state: 'corrected', ...last };
  if (items.some(isPurDue)) return { state: 'due', ...last };
  return added.length ? { state: 'added', ...last } : null;
}
