/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import type { ReportedApplication } from './pesticide-report-email';
import { appliedDays, monthDays, pasteRows, purRowsText, purSummaryText, recentMonths, summaryCsv, summaryRows } from './pur-log';

// 6 PM on December 31 in San Francisco, already January 1 in UTC.
const NEW_YEARS_EVE = new Date('2027-01-01T02:00:00Z');

describe('the days a filter covers', () => {
  it('uses the day in San Francisco', () => {
    expect(appliedDays('7d', NEW_YEARS_EVE)).toEqual({ start: '2026-12-25', end: '2027-01-01' });
    expect(appliedDays('30d', NEW_YEARS_EVE)).toEqual({ start: '2026-12-02', end: '2027-01-01' });
    expect(appliedDays('this_month', NEW_YEARS_EVE)).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });
  it('goes back a year from January', () => {
    expect(appliedDays('last_month', new Date('2027-01-15T20:00:00Z'))).toEqual({ start: '2026-12-01', end: '2027-01-01' });
    expect(monthDays('2026-12')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
    expect(recentMonths(3, new Date('2027-01-15T20:00:00Z')).map(item => item.label)).toEqual(['January 2027', 'December 2026', 'November 2026']);
  });
});

const application = (change: Partial<ReportedApplication>): ReportedApplication => ({ product: 'FourStar Briquet', registrationNumber: '83362-3-AA', amount: 1, unit: 'Briquets', appliedAt: '2026-12-02T18:00:00Z', location: '1 Main St', crossStreet: null, zipCode: '94110', ...change });

describe('the monthly summary', () => {
  it('adds amounts, including ones the database returns as text', () => {
    expect(summaryRows([application({ amount: '0.1' }), application({ amount: 0.2 })])).toEqual([
      { product: 'FourStar Briquet', registration: '83362-3-AA', unit: 'Briquets', total: 0.3, applications: 2, noAmount: 0 },
    ]);
  });
  it('never adds two units or two registration numbers together', () => {
    const rows = summaryRows([application({}), application({ unit: 'oz' }), application({ registrationNumber: null })]);
    expect(rows.map(row => [row.registration, row.unit, row.total])).toEqual([['', 'Briquets', 1], ['83362-3-AA', 'Briquets', 1], ['83362-3-AA', 'oz', 1]]);
  });
  it('counts an application with no amount and says so', () => {
    expect(summaryRows([application({}), application({ amount: null })])[0]).toMatchObject({ total: 1, applications: 2, noAmount: 1 });
  });
  it('makes a CSV', () => {
    expect(summaryCsv(summaryRows([application({ product: 'Oil, clear' })]))).toBe('Product,EPA Reg. No.,Total amount,Unit,Applications,Applications with no amount\r\n"Oil, clear",83362-3-AA,1,Briquets,1,0\r\n');
  });
});

const report = {
  location: '1 Main St', crossStreet: '2nd St', zipCode: '94110', technicianName: 'Ana', answers: { exactSpot: 'NW corner', waterSource: 'Catch basin' },
  pesticides: [
    { product: 'FourStar Briquet', registration: '83362-3-AA', amount: 2, unit: 'Briquets', appliedAt: '2026-12-02T18:00:00Z', mistake: false, purHistory: [] },
    { product: 'Wrong one', registration: '1-1', amount: 9, unit: 'oz', appliedAt: '2026-12-02T18:00:00Z', mistake: true, purHistory: [] },
  ],
};

describe('copying for PUR', () => {
  it('gives each application a row and leaves out mistakes', () => {
    const [headings, ...rows] = purRowsText([report]).split('\n');
    expect(headings!.split('\t')).toHaveLength(12);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.split('\t').slice(1)).toEqual(['1 Main St', 'NW corner', '2nd St', '94110', 'Catch basin', 'FourStar Briquet', '83362-3-AA', '2', 'Briquets', 'Ana', 'Not in PUR yet']);
  });
  it('says when an application is already in PUR, so nobody enters it twice', () => {
    const { mistake, purHistory: _none, ...inPur } = report.pesticides[0]!;
    const marked = { ...report, pesticides: [{ ...inPur, mistake, purHistory: [{ inPur, by: 'Ana', at: '2026-12-03T18:00:00Z' }] }] };
    expect(purRowsText([marked]).endsWith('\tAlready in PUR')).toBe(true);
  });
  it('leaves out a product with no EPA registration number, which PUR would refuse', () => {
    const mixed = { ...report, pesticides: [report.pesticides[0]!, { ...report.pesticides[0]!, product: 'BTI Dunk', registration: ' ' }] };
    expect(purRowsText([mixed]).split('\n')).toHaveLength(2);
    expect(purRowsText([mixed])).not.toContain('BTI Dunk');
    expect(purSummaryText(mixed)).not.toContain('BTI Dunk');
  });
  it('keeps a cell in its column, and never pastes a formula', () => {
    expect(pasteRows([['a\tb\nc', '=1+1', 'say "hi"', 3, null]])).toBe("a b c\t'=1+1\tsay \"hi\"\t3\t");
  });
  it('guards a formula hidden inside quotes, which a spreadsheet would run after dropping them', () => {
    expect(pasteRows([['"=1+1"', ' @x', -2]])).toBe(`'"=1+1"\t'@x\t-2`);
  });
  it('sums up one report in words', () => {
    expect(purSummaryText(report)).toContain('1 Main St, NW corner, Near 2nd St, 94110\nCatch basin · Target: Mosquitoes\nFourStar Briquet, 2 briquets, EPA Reg. No. 83362-3-AA, applied ');
    expect(purSummaryText(report)).not.toContain('Wrong one');
  });
});
