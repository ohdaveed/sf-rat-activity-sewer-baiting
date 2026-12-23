import { PESTICIDE_UNITS, type PesticideUnit } from './pest-details';

// Pesticide technicians apply for mosquitoes. The state gets a report of every application.

/** Registration numbers include California's letter code, as the state report asks. */
export const PESTICIDES = {
  'FourStar Briquets': { registration: '83362-3-AA', unit: 'Briquets' },
  CocoBear: { registration: '8329-93-AA', unit: 'fl oz' },
} as const satisfies Record<string, { registration: string; unit: PesticideUnit }>;
type ListedPesticide = keyof typeof PESTICIDES;
export const PESTICIDE_CHOICES = [...(Object.keys(PESTICIDES) as ListedPesticide[]), 'Other'] as const;

/** One product as typed on the form. The name, registration number and unit are asked only for "Other". */
export type PesticideAnswer = { product: ListedPesticide | 'Other'; amount: string; name?: string; registration?: string; unit?: PesticideUnit };
export type PesticideRecord = { product: string; registration: string; amount: number; unit: PesticideUnit };

/** Supervisors' instruction: one briquet per catch basin. The technician can change it. */
export const newPesticide = (product: PesticideAnswer['product'], waterSources: readonly string[]): PesticideAnswer => ({
  product, amount: product === 'FourStar Briquets' && waterSources.length === 1 && waterSources[0] === 'Catch basin' ? '1' : '',
});

const amountOf = (value: string) => {
  const amount = value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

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
