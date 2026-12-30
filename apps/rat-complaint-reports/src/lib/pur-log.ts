import { sfDateTime } from './activity-row';
import { serializeCsv } from './complaints-csv';
import { amountText } from './pest-details';
import { sfDayOf } from './pestec-timing';
import { purTask, type PurMark, type PurTask } from './pesticide';

// What the PUR Log filters by, copies and totals.

/** One pesticide application, as the monthly summary reads it. */
export type ReportedApplication = {
  product: string | null;
  registrationNumber: string | null;
  amount: number | string | null;
  unit: string | null;
  appliedAt: string | null;
  location: string | null;
  crossStreet: string | null;
  zipCode: string | null;
};

export const APPLIED_RANGES = ['7d', '30d', 'this_month', 'last_month'] as const;
export type AppliedRange = (typeof APPLIED_RANGES)[number];
export const APPLIED_LABELS: Record<AppliedRange, string> = { '7d': 'Past 7 days', '30d': 'Past 30 days', this_month: 'This month', last_month: 'Last month' };

const day = (date: Date) => date.toISOString().slice(0, 10);

/** The first day of a month (YYYY-MM), and the first day after it. */
export function monthDays(month: string): { start: string; end: string } {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return { start: `${month}-01`, end: day(new Date(Date.UTC(year, number, 1))) };
}

/** The San Francisco days a range covers: from `start` up to, but not including, `end`. "Past 7 days" includes today. */
export function appliedDays(range: AppliedRange, now = new Date()): { start: string; end: string } {
  const today = sfDayOf(now);
  const [year, month, date] = today.split('-').map(Number) as [number, number, number];
  if (range === 'this_month') return monthDays(today.slice(0, 7));
  if (range === 'last_month') return monthDays(day(new Date(Date.UTC(year, month - 2, 1))).slice(0, 7));
  return { start: day(new Date(Date.UTC(year, month - 1, date - (range === '7d' ? 6 : 29)))), end: day(new Date(Date.UTC(year, month - 1, date + 1))) };
}

/** This month and the ones before it, newest first, for the monthly summary's menu. */
export function recentMonths(count = 12, now = new Date()): Array<{ value: string; label: string }> {
  const [year, month] = sfDayOf(now).split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, back) => {
    const first = new Date(Date.UTC(year, month - 1 - back, 1));
    return { value: day(first).slice(0, 7), label: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(first) };
  });
}

export type SummaryRow = { product: string; registration: string; unit: string; total: number; applications: number; /** Applications with no amount, which the total can't include. */ noAmount: number };

/**
 * One month's applications by product. A product recorded in two units, or under two registration numbers, gets a row for
 * each, because nothing here converts one unit to another.
 */
export function summaryRows(applications: readonly ReportedApplication[]): SummaryRow[] {
  const rows = new Map<string, SummaryRow>();
  for (const item of applications) {
    const [product, registration, unit] = [item.product?.trim() || 'Product not recorded', item.registrationNumber?.trim() ?? '', item.unit?.trim() ?? ''];
    const key = JSON.stringify([product, registration, unit]);
    const row = rows.get(key) ?? { product, registration, unit, total: 0, applications: 0, noAmount: 0 };
    const amount = item.amount === null || item.amount === '' ? NaN : Number(item.amount);
    row.applications += 1;
    // Rounded so 0.1 + 0.2 stays 0.3.
    if (Number.isFinite(amount)) row.total = Math.round((row.total + amount) * 10_000) / 10_000;
    else row.noAmount += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.product.localeCompare(b.product) || a.registration.localeCompare(b.registration) || a.unit.localeCompare(b.unit));
}

export const SUMMARY_HEADERS = ['Product', 'EPA Reg. No.', 'Total amount', 'Unit', 'Applications', 'Applications with no amount'];
export const summaryCells = (row: SummaryRow) => [row.product, row.registration, row.total, row.unit, row.applications, row.noAmount];
export const summaryCsv = (rows: readonly SummaryRow[]) => serializeCsv(SUMMARY_HEADERS, rows.map(summaryCells));

/**
 * A cell on the clipboard. A spreadsheet drops quotes around a pasted cell and then reads what is inside, so a cell that
 * starts with a quote is guarded like one that starts a formula. A number is not a formula and stays a number.
 */
const pasteCell = (cell: string | number | null) => {
  if (typeof cell === 'number') return String(cell);
  const text = (cell ?? '').replace(/\s+/g, ' ').trim();
  return /^["=+\-@]/.test(text) ? `'${text}` : text;
};
/** Rows to paste into a spreadsheet, with a tab between columns. */
export const pasteRows = (rows: ReadonlyArray<ReadonlyArray<string | number | null>>) => rows.map(row => row.map(pasteCell).join('\t')).join('\n');

export type PurSite = { location: string; crossStreet: string; zipCode: string; technicianName: string; answers: { exactSpot?: string | null; waterSource?: string | null } };
export type PurApplied = { product: string; registration: string; amount: number | null; unit: string; appliedAt: string; mistake: boolean };

type PurCopied = PurApplied & { purHistory: readonly PurMark[] };
/** Leaves out an entry made by mistake, and one PUR won't take yet because it has no EPA registration number. */
export const canCopyForPur = (item: PurCopied) => !item.mistake && purTask(item) !== 'blocked';

export const siteText = (report: PurSite) =>
  [report.location, report.answers.exactSpot, report.crossStreet && `Near ${report.crossStreet}`, report.zipCode].filter(Boolean).join(', ');

export const PUR_HEADERS = ['Applied', 'Location', 'Exact spot', 'Cross street', 'ZIP code', 'Site', 'Product', 'EPA Reg. No.', 'Amount', 'Unit', 'Technician'];
/** One application as a row. */
export const purCells = (report: PurSite, item: PurApplied) => [
  sfDateTime(item.appliedAt), report.location, report.answers.exactSpot ?? '', report.crossStreet, report.zipCode, report.answers.waterSource ?? '',
  item.product, item.registration, item.amount, item.unit, report.technicianName,
];
const PUR_STANDING: Record<Exclude<PurTask, 'blocked'>, string> = { none: 'Already in PUR', add: 'Not in PUR yet' };
/**
 * Every application on these reports, with the headings. Leaves out the ones entered by mistake, which don't belong in PUR, and the ones
 * with no EPA registration number, which can't go in yet. The last
 * column says where each stands, so nobody enters one twice.
 */
export const purRowsText = (reports: ReadonlyArray<PurSite & { pesticides: readonly PurCopied[] }>) =>
  pasteRows([[...PUR_HEADERS, 'PUR'], ...reports.flatMap(report => report.pesticides.filter(canCopyForPur).map(item => [...purCells(report, item), PUR_STANDING[purTask(item) as keyof typeof PUR_STANDING]]))]);

/** One report in words, a fact on each line. */
export const purSummaryText = (report: PurSite & { pesticides: readonly PurCopied[] }) => [
  siteText(report),
  [report.answers.waterSource, 'Target: Mosquitoes'].filter(Boolean).join(' · '),
  ...report.pesticides.filter(canCopyForPur).map(item =>
    `${item.product}, ${amountText(item.amount, item.unit) || 'amount not recorded'}, EPA Reg. No. ${item.registration || 'not recorded'}, applied ${sfDateTime(item.appliedAt) || 'at a time not recorded'}`),
  report.technicianName && `Technician: ${report.technicianName}`,
].filter(Boolean).join('\n');
