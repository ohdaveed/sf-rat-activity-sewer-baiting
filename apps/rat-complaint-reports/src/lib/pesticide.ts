import { sfDateTime } from './activity-row';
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

export type SavedPesticide = { product: string; registration: string; amount: number | null; unit: string; mistake: boolean; appliedAt?: string };
/** Why a saved application is corrected. One of these is always picked, so a review can count each kind. */
export const CORRECTION_REASONS = ['Wrong amount', 'Wrong product details', 'Wrong date or time', 'Duplicate entry', 'Nothing was applied', 'Other'] as const;
export type CorrectionReason = (typeof CORRECTION_REASONS)[number];
/** These two take the application out of what is reported to the state. The others change it. */
export const removesApplication = (code: CorrectionReason) => code === 'Duplicate entry' || code === 'Nothing was applied';

/**
 * One change to a saved application. The state's records have to show what was changed and why.
 * `reason` is the line people read. Pesticide corrections made before the list have only that, in the person's own
 * words. Mosquito corrections no longer ask for a reason, but older ones have it.
 */
export type PesticideCorrection = { was: string; now: string; code?: CorrectionReason; reason?: string; by: string; at: string };

/** What still needs answering in a correction. `removing` is true when the application is being taken out, not changed. */
export function correctionProblem(code: CorrectionReason | '', note: string, removing: boolean): string {
  if (!code) return 'Choose what was wrong.';
  if (removesApplication(code) !== removing) return removing ? 'Choose “Duplicate entry” or “Nothing was applied” to take this out.' : 'A duplicate or an application that never happened is taken out, not changed.';
  return code === 'Other' && !note.trim() ? 'Say what was wrong.' : '';
}

const savedLine = (item: SavedPesticide) => (item.mistake
  ? 'Entered by mistake'
  : `${item.product} (${item.registration || 'no registration number'}), ${amountText(item.amount, item.unit)}`);

/** The form's times have no seconds. A time nobody recorded isn't a difference: marks made before they kept the time have none. */
const sameTime = (a?: string, b?: string) => !a || !b || Math.floor(Date.parse(a) / 60_000) === Math.floor(Date.parse(b) / 60_000);
const appliedLine = (item: SavedPesticide) => `${savedLine(item)}, applied ${sfDateTime(item.appliedAt) || 'at a time not recorded'}`;

/** What is wrong with a corrected time, or ''. */
export const appliedAtProblem = (value: string | undefined, now = Date.now()) => {
  const time = Date.parse(value ?? '');
  if (Number.isNaN(time)) return 'Enter when it was applied.';
  return time > now ? 'The time it was applied can’t be in the future.' : '';
};

/** The history with this change added, or null when nothing changed. */
export function correctPesticide(saved: SavedPesticide, next: SavedPesticide, history: readonly PesticideCorrection[], by: { name: string; at: string; code: CorrectionReason; note: string }): PesticideCorrection[] | null {
  const line = sameTime(saved.appliedAt, next.appliedAt) && Boolean(saved.appliedAt) === Boolean(next.appliedAt) ? savedLine : appliedLine;
  const [was, now] = [line(saved), line(next)];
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

/** A saved JSON list, or null when it can't be read. One bad record must not stop the page or the PUR list from opening. */
function savedList<T>(raw: string): T[] | null {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value as T[] : null;
  } catch {
    return null;
  }
}

export function readCorrections(raw: unknown): PesticideCorrection[] {
  if (typeof raw !== 'string' || !raw) return [];
  // The text stays in the entry, so the next correction saves it again instead of writing over it.
  return savedList<PesticideCorrection>(raw) ?? [{ was: 'Earlier corrections can’t be read', now: raw, by: '', at: '' }];
}

/** Marks made before times could be corrected have no `appliedAt`. */
type InPur = Omit<SavedPesticide, 'mistake'>;
/**
 * One time someone said PUR was up to date: what it holds for this application since then. Null means not in PUR.
 * An undone mark stays in the history with who undid it, but no longer counts.
 */
export type PurMark = { inPur: InPur | null; by: string; at: string; undone?: { by: string; at: string }; /** Older marks that can't be read, kept as saved. */ unread?: string };
type PurRecord = SavedPesticide & { purHistory: readonly PurMark[] };

/** The mark that counts now. */
export const currentPurMark = (history: readonly PurMark[]) => history.filter(mark => !mark.undone).at(-1);

/** What PUR should hold for this application. */
export const forPur = ({ mistake, product, registration, amount, unit, appliedAt }: SavedPesticide): InPur | null => (mistake ? null : { product, registration, amount, unit, ...(appliedAt && { appliedAt }) });

/** Adds the time to marks made before marks kept it. Used when the time is corrected, so PUR shows as out of date. */
export const withMarkTimes = (history: readonly PurMark[], appliedAt: string) =>
  history.map(mark => (mark.inPur && !mark.inPur.appliedAt ? { ...mark, inPur: { ...mark.inPur, appliedAt } } : mark));

export type PurTask = 'add' | 'change' | 'remove' | 'blocked' | 'none';
/** Whether staff can do it in PUR now. "blocked" waits for someone to add the EPA registration number, which PUR asks for. */
export const isPurDue = (task: PurTask) => task !== 'none' && task !== 'blocked';

/** What staff still have to do in the state's Pesticide Use Report (PUR), where they enter each application by hand. */
export function purTask(item: PurRecord): { task: PurTask; inPur: string; now: string } {
  const [had, wanted] = [currentPurMark(item.purHistory)?.inPur ?? null, forPur(item)];
  // Compares the values, not the wording, so rewording the line never makes an old mark look out of date.
  const same = had && wanted ? had.product === wanted.product && had.registration === wanted.registration && had.amount === wanted.amount && had.unit === wanted.unit && sameTime(had.appliedAt, wanted.appliedAt) : had === wanted;
  const describe = had && wanted && !sameTime(had.appliedAt, wanted.appliedAt) ? appliedLine : savedLine;
  const line = (value: InPur | null) => (value ? describe({ ...value, mistake: false }) : '');
  return { task: same ? 'none' : !had ? (item.registration.trim() ? 'add' : 'blocked') : wanted ? 'change' : 'remove', inPur: line(had), now: line(wanted) };
}

/** What to do in PUR for one application, in words. When only the amount changed, the product is named once. */
export function purTaskText(item: PurRecord): string {
  const { task, inPur, now } = purTask(item);
  if (task === 'add') return `Add ${now}`;
  if (task === 'remove') return `Remove ${inPur}`;
  if (task === 'blocked') return `Add the EPA registration number for ${item.product || 'this product'} before entering it`;
  if (task === 'none') return now && `Already in PUR: ${now}`;
  const had = currentPurMark(item.purHistory)?.inPur;
  const [was, is] = [had ? amountText(had.amount, had.unit) : '', amountText(item.amount, item.unit)];
  const moved = !sameTime(had?.appliedAt, item.appliedAt);
  if (had && moved && purTask({ ...item, appliedAt: had.appliedAt }).task === 'none') {
    return `Change when ${savedLine(item)} was applied: from ${sfDateTime(had.appliedAt)} to ${sfDateTime(item.appliedAt)}`;
  }
  return !moved && had?.product === item.product && had.registration === item.registration && was && is
    ? `Change ${item.product} (${item.registration || 'no registration number'}) from ${was} to ${is}`
    : `Change ${inPur} to ${now}`;
}

/** Where a report stands with PUR, for its badge. Null when nothing of it is in PUR and nothing has to go in. */
export function purStatus(items: readonly PurRecord[]): 'pending' | 'needs_updating' | 'blocked' | 'added' | null {
  const tasks = items.map(purTask);
  const inPur = tasks.some(item => item.inPur);
  if (tasks.some(item => isPurDue(item.task))) return inPur ? 'needs_updating' : 'pending';
  if (tasks.some(item => item.task === 'blocked')) return 'blocked';
  return inPur ? 'added' : null;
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
  return savedList<PurMark>(raw) ?? [{ inPur: null, by: '', at: '', undone: { by: '', at: '' }, unread: raw }];
}

/** The most pesticide records one tap can mark in PUR. */
export const PUR_MARK_MAX = 100;
