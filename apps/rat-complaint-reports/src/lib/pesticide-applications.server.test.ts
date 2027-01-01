/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real loader against a pretend database that pages the way Postgres does.
type Row = Record<string, unknown>;
let rows: Row[] = [];
let summaryRows: Row[] = [];
let calls: { query: string; params: unknown[] }[] = [];
mock.module('zitejs/db', () => ({ zite: { sql: async (call: { query: string; params: unknown[] }) => {
  calls.push(call);
  if (call.query.includes('WITH "ApplicationsForMonth"')) return { rows: summaryRows };
  const offset = Number(call.params[2]);
  return { rows: rows.slice(offset, offset + Number(/LIMIT (\d+)/.exec(call.query)![1])) };
} } }));
const { inSanFrancisco, loadApplications, loadMonthlyApplicationSummary } = await import('./pesticide-applications.server');

const place = (zipCode: string | null, latitude: number | string | null = null, longitude: number | string | null = null) => ({ zipCode, latitude, longitude });
const load = () => loadApplications('2026-11-01', '2026-12-01');
beforeEach(() => { rows = []; summaryRows = []; calls = []; });

describe('which applications are in San Francisco', () => {
  it('keeps one with a San Francisco ZIP, or a pin there when the ZIP is missing or mistyped', () => {
    for (const row of [place('94110'), place(' 94110 '), place('94110-1234'), place('', 37.76, -122.42), place('9411', 37.76, -122.42), place('49110', '37.76', '-122.42')]) expect(inSanFrancisco(row)).toBe(true);
  });
  it('keeps one with neither, so it is not lost without anyone knowing', () => {
    for (const row of [place(null), place(' '), place('', 0, 0)]) expect(inSanFrancisco(row)).toBe(true);
  });
  it('leaves out one somewhere else', () => {
    for (const row of [place('94601'), place('94601', 37.80, -122.27), place('', 37.80, -122.27)]) expect(inSanFrancisco(row)).toBe(false);
  });
});

describe('loadApplications', () => {
  it('asks for the month it was given, and stops after one short page', async () => {
    rows = [{ id: 'a', ...place('94110') }, { id: 'b', ...place('94601') }, { id: 'c', ...place('9411', 37.76, -122.42) }];
    expect((await load()).map(row => (row as Row).id)).toEqual(['a', 'c']);
    expect(calls.map(call => call.params)).toEqual([['2026-11-01', '2026-12-01', 0]]);
  });
  it('reads every page, even when a full one has records left out', async () => {
    rows = Array.from({ length: 2_500 }, (_, id) => ({ id, ...place(id % 2 ? '94110' : '94601') }));
    expect(await load()).toHaveLength(1_250);
    expect(calls.map(call => call.params[2])).toEqual([0, 1_000, 2_000]);
  });
  it('asks once more after a last page that is exactly full', async () => {
    rows = Array.from({ length: 1_000 }, (_, id) => ({ id, ...place('94110') }));
    expect(await load()).toHaveLength(1_000);
    expect(calls).toHaveLength(2);
  });
});

describe('monthly application summary', () => {
  it('returns SQL-grouped monthly totals and counts without paging through every application', async () => {
    summaryRows = [
      { product: 'FourStar Briquet', registration: '83362-3-AA', unit: 'Briquets', total: '5', applications: '3', noAmount: '1' },
      { product: 'CocoBear Oil', registration: '8329-93-AA', unit: 'fl oz', total: '2.5', applications: '1', noAmount: '0' },
    ];
    expect(await loadMonthlyApplicationSummary('2026-11-01', '2026-12-01')).toEqual([
      { product: 'CocoBear Oil', registration: '8329-93-AA', unit: 'fl oz', total: 2.5, applications: 1, noAmount: 0 },
      { product: 'FourStar Briquet', registration: '83362-3-AA', unit: 'Briquets', total: 5, applications: 3, noAmount: 1 },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.params).toEqual(['2026-11-01', '2026-12-01']);
    expect(calls[0]?.query).toContain('SUM("amount")');
    expect(calls[0]?.query).toContain('COUNT(*) FILTER (WHERE "amount" IS NULL)');
    expect(calls[0]?.query).toContain('GROUP BY 1, 2, 3');
    expect(calls[0]?.query).toContain('EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications"');
    expect(calls[0]?.query).toContain('NOT ILIKE \'TEST%\'');
    expect(calls[0]?.query).toContain('BTRIM(COALESCE("p"."zipCode", \'\')) LIKE \'941%\'');
    expect(calls[0]?.query).not.toContain('LIMIT');
  });
});
