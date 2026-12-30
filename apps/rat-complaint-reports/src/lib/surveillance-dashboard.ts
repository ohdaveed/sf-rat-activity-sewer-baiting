import { LIFE_STAGES, WATER_SOURCES } from './pest-details';
import { addDays, sfDayOf } from './pestec-timing';
import { serializeCsv } from './complaints-csv';
import type { SummaryRow } from './pur-log';

export const SURVEILLANCE_RANGES = [30, 90, 365] as const;
export type SurveillanceRange = typeof SURVEILLANCE_RANGES[number];
export type CountRow = { label: string; count: number };
export type MonthRow = { month: string; reports: number; failures: number };
export type SurveillanceDashboard = {
  start: string; end: string; today: string; includePractice: boolean;
  reports: number; failures: number; repeatSites: number | null;
  months: MonthRow[]; stages: CountRow[]; sources: CountRow[]; levels: CountRow[];
  pesticide: SummaryRow[];
  followUps: { open: number; overdue: number; ready: number; scope: 'team' | 'mine' } | null;
};

export const STAGE_LABELS = [...LIFE_STAGES, 'Not recorded'] as const;
export const SOURCE_LABELS = [...WATER_SOURCES, 'Not recorded'] as const;
export const LEVEL_LABELS = ['Low', 'Moderate', 'High', 'Not recorded'] as const;
export const count = (value: unknown) => Number(value ?? 0);

export function surveillancePeriod(range: SurveillanceRange, now = new Date()) {
  const today = sfDayOf(now);
  return { today, start: addDays(today, 1 - range), end: addDays(today, 1) };
}
export function makeMonths(start: string, today: string, rows: ReadonlyArray<MonthRow>): MonthRow[] {
  const [year, month] = start.split('-').map(Number);
  const byMonth = new Map(rows.map(row => [row.month, row]));
  const result: MonthRow[] = [];
  for (let i = 0; i < 13; i++) {
    const key = new Date(Date.UTC(year, month - 1 + i, 1)).toISOString().slice(0, 7);
    if (key > today.slice(0, 7)) break;
    result.push(byMonth.get(key) ?? { month: key, reports: 0, failures: 0 });
  }
  return result;
}
export const monthLabel = (month: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', year: '2-digit' }).format(new Date(month + '-01T00:00:00Z'));

export function surveillanceCsv(data: SurveillanceDashboard): string {
  const rows: Array<Array<string | number>> = [];
  const add = (section: string, label: string, count: number | null, amount: number | string = '', unit = '', registration = '', missing: number | string = '') =>
    rows.push([data.start, data.today, data.includePractice ? 'Included' : 'Excluded by name', section, label, count ?? 'Unavailable', amount, unit, registration, missing]);
  add('Overview', 'Mosquito reports', data.reports);
  add('Overview', 'Treatment failure sightings', data.failures);
  add('Overview', 'Registry sites with repeat failure sightings', data.repeatSites);
  for (const month of data.months) {
    add('Monthly mosquito reports', month.month, month.reports);
    add('Monthly failure sightings', month.month, month.failures);
  }
  for (const [section, entries] of [['Life stage', data.stages], ['Water source', data.sources], ['Level', data.levels]] as const)
    for (const entry of entries) add(section, entry.label, entry.count);
  for (const row of data.pesticide) add('Staff pesticide applications', row.product, row.applications, row.noAmount === row.applications ? '' : row.total, row.unit, row.registration, row.noAmount);
  if (data.followUps) {
    const section = data.followUps.scope === 'team' ? 'Current team follow-ups (all dates)' : 'My current follow-ups (all dates)';
    add(section, 'Open or in progress', data.followUps.open);
    add(section, 'Overdue', data.followUps.overdue);
    add(section, 'Ready for review', data.followUps.ready);
  }
  return serializeCsv(['From (SF)', 'Through (SF)', 'Named practice records', 'Section', 'Measure', 'Count', 'Amount', 'Unit', 'EPA registration number', 'Applications with no amount'], rows);
}
