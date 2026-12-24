import { amountText, PESTICIDE_UNITS, type PesticideUnit } from './pest-details';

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

/**
 * What is wrong with a registration number someone typed. The state's form takes the number after "EPA Reg. No." and
 * says not to use the establishment number, which has a state's letters in the middle: 2724-TX-1.
 */
export function registrationProblem(value: string): string {
  const number = value.trim();
  if (/^\d+-[a-z]{2,3}-\d+$/i.test(number)) return 'That looks like the establishment number (EPA Est. No.). Enter the registration number (EPA Reg. No.).';
  return /\d/.test(number) ? '' : 'Enter the registration number from the label.';
}

const amountOf = (value: string) => (/^\d{1,5}(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0 ? Number(value) : null);

export function pesticideProblem(used: readonly PesticideAnswer[]): string {
  if (!used.length) return 'Choose the pesticide you applied.';
  for (const item of used) {
    const name = item.product === 'Other' ? item.name?.trim() : item.product;
    if (!name) return 'Enter the product name.';
    if (item.product === 'Other' && registrationProblem(item.registration ?? '')) return registrationProblem(item.registration ?? '');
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
/** Why a saved application is corrected. One of these is always picked, so a review can count each kind. */
export const CORRECTION_REASONS = ['Wrong amount', 'Wrong product details', 'Duplicate entry', 'Nothing was applied', 'Other'] as const;
export type CorrectionReason = (typeof CORRECTION_REASONS)[number];
/** These two take the application out of what is reported to the state. The others change it. */
export const removesApplication = (code: CorrectionReason) => code === 'Duplicate entry' || code === 'Nothing was applied';

/**
 * One change to a saved application. The state's records have to show what was changed and why.
 * `reason` is the line people read. Pesticide corrections made before the list have only that, in the person's own
 * words. Mosquito corrections no longer ask for a reason, but older ones have it.
 */
export type PesticideCorrection = { was: string; now: string; code?: CorrectionReason; reason?: string; by: string; at: string };

type ProductOnLabel = Pick<SavedPesticide, 'product' | 'registration'> & Partial<SavedPesticide>;
/** What still needs fixing in a correction. `next` is null when the application is being taken out. */
export function correctionProblem(code: CorrectionReason | '', note: string, saved: ProductOnLabel, next: ProductOnLabel | null): string {
  if (!code) return 'Choose what was wrong.';
  if (removesApplication(code)) return next ? 'A duplicate or an application that never happened is taken out, not changed.' : '';
  if (!next) return 'Choose “Duplicate entry” or “Nothing was applied” to take this out.';
  if (code === 'Wrong amount' && (next.product !== saved.product || next.registration !== saved.registration)) return 'You changed the product. Choose “Wrong product details”.';
  return code === 'Other' && !note.trim() ? 'Say what was wrong.' : '';
}

const savedLine = (item: SavedPesticide) => (item.mistake
  ? 'Entered by mistake'
  : `${item.product} (${item.registration || 'no registration number'}), ${amountText(item.amount, item.unit)}`);

/** The history with this change added, or null when nothing changed. */
export function correctPesticide(saved: SavedPesticide, next: SavedPesticide, history: readonly PesticideCorrection[], by: { name: string; at: string; code: CorrectionReason; note: string }): PesticideCorrection[] | null {
  const [was, now] = [savedLine(saved), savedLine(next)];
  const reason = [by.code === 'Other' ? '' : by.code, by.note.trim()].filter(Boolean).join(': ');
  return was === now ? null : [...history, { was, now, code: by.code, reason, by: by.name, at: by.at }];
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

type InPur = Omit<SavedPesticide, 'mistake'>;
/**
 * One time someone said PUR was up to date: what it holds for this application since then. Null means not in PUR.
 * An undone mark stays in the history with who undid it, but no longer counts.
 */
export type PurMark = { inPur: InPur | null; by: string; at: string; undone?: { by: string; at: string } };
type PurRecord = SavedPesticide & { purHistory: readonly PurMark[] };

/** The mark that counts now. */
export const currentPurMark = (history: readonly PurMark[]) => history.filter(mark => !mark.undone).at(-1);

/** What PUR should hold for this application. */
export const forPur = ({ mistake, product, registration, amount, unit }: SavedPesticide): InPur | null => (mistake ? null : { product, registration, amount, unit });

/**
 * What a record still lacks before staff can enter it in PUR, as a sentence, or nothing. The state's form asks for each
 * product's registration number and amount. A record entered by mistake is not entered, so it lacks nothing.
 */
export function purGap(item: SavedPesticide): string {
  if (item.mistake) return '';
  const missing = [!item.product.trim() && 'name', !item.registration.trim() && 'registration number', !(item.amount !== null && item.amount > 0) && 'amount', !item.unit && 'unit'].filter(part => typeof part === 'string');
  if (!missing.length) return '';
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} or ${missing.at(-1)}` : missing[0];
  return `${item.product.trim() || 'This product'} has no ${list}.`;
}

/** What staff still have to do in the state's Pesticide Use Report (PUR), where they enter each application by hand. */
export function purTask(item: PurRecord): { task: 'add' | 'change' | 'remove' | 'none'; inPur: string; now: string } {
  const [had, wanted] = [currentPurMark(item.purHistory)?.inPur ?? null, forPur(item)];
  // Compares the values, not the wording, so rewording the line never makes an old mark look out of date.
  const same = had && wanted ? had.product === wanted.product && had.registration === wanted.registration && had.amount === wanted.amount && had.unit === wanted.unit : had === wanted;
  const line = (value: InPur | null) => (value ? savedLine({ ...value, mistake: false }) : '');
  return { task: same ? 'none' : !had ? 'add' : wanted ? 'change' : 'remove', inPur: line(had), now: line(wanted) };
}

/** What to do in PUR for one application, in words. When only the amount changed, the product is named once. */
export function purTaskText(item: PurRecord): string {
  const { task, inPur, now } = purTask(item);
  if (task === 'add') return `Add ${now}`;
  if (task === 'remove') return `Remove ${inPur}`;
  if (task === 'none') return now && `Already there: ${now}`;
  const had = currentPurMark(item.purHistory)?.inPur;
  const [was, is] = [had ? amountText(had.amount, had.unit) : '', amountText(item.amount, item.unit)];
  return had?.product === item.product && had.registration === item.registration && was && is
    ? `Change ${item.product} (${item.registration || 'no registration number'}) from ${was} to ${is}`
    : `Change ${inPur} to ${now}`;
}

const latest = <T extends { at: string }>(events: readonly T[]) => events.reduce<T | null>((last, event) => (!last || event.at > last.at ? event : last), null);

/** The latest mark that counts on any of a report's records. One tap gives all of them the same time, so Undo can find them. */
export const lastPurMark = (items: readonly PurRecord[]) => latest(items.flatMap(item => currentPurMark(item.purHistory) ?? []));

/** Who last undid a mark on a report, unless someone has marked it again since. */
export function lastPurUndo(items: readonly PurRecord[]) {
  const undo = latest(items.flatMap(item => item.purHistory.flatMap(mark => mark.undone ?? [])));
  return undo && undo.at > (lastPurMark(items)?.at ?? '') ? undo : null;
}

export function readPurHistory(raw: unknown): PurMark[] {
  if (typeof raw !== 'string' || !raw) return [];
  const value: unknown = JSON.parse(raw);
  return Array.isArray(value) ? value as PurMark[] : [];
}
