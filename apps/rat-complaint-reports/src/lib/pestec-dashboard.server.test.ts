/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real dashboard loader against pretend rows. The database's own work is answered by the wording of each query.
type Row = Record<string, unknown>;
let requests: Row[] = [];
let findings: Row[] = [];
let bait: Row[] = [];
let queries: string[] = [];
const isSewerProblem = (row: Row) => Boolean(row.obstructed);
mock.module('zitejs/db', () => ({ zite: { sql: async ({ query }: { query: string }) => {
  queries.push(query);
  if (query.includes('AS "firstVisitDay"')) return { rows: requests };
  if (query.includes('date_trunc')) return { rows: bait };
  if (!query.includes('AS "locationId"')) return { rows: [] };
  const where = query.slice(query.lastIndexOf('WHERE'));
  const wanted = findings.filter(row => (where.includes('obstructed') && isSewerProblem(row)) || (where.includes('mosquitoesSeen') && row.mosquitoesSeen));
  return { rows: wanted.slice(0, Number(/LIMIT (\d+)/.exec(query)![1])) };
} } }));
const { loadPestecDashboard } = await import('./pestec-dashboard.server');

const now = new Date('2026-12-22T20:00:00Z');
const load = () => loadPestecDashboard(90, now);
const request = (extra: Row): Row => ({ requestId: 'r1', pestecStatus: 'Treated', sentToPestecAt: '2026-11-01T18:00:00Z', pestecLinkExpiresAt: '2027-03-01T18:00:00Z', firstVisitDay: null, visitDays: extra.firstVisitDay ?? null, ...extra });

beforeEach(() => { requests = []; findings = []; bait = []; queries = []; });

describe('how fast Pestec answered', () => {
  it('counts a late report as late after the request is sent again', async () => {
    requests = [request({ firstVisitDay: '2026-12-05' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 0, medianDays: 34 });
    // Sent again on December 15, ten days after the report.
    requests = [request({ firstVisitDay: '2026-12-05', sentToPestecAt: '2026-12-15T18:00:00Z' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 0, medianDays: 34 });
  });
  it('goes by the last send for a report that came after it', async () => {
    requests = [request({ firstVisitDay: '2026-11-19', sentToPestecAt: '2026-11-15T18:00:00Z' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 1, medianDays: 4 });
  });
  it('leaves out a report dated before the request was first sent', async () => {
    requests = [request({ firstVisitDay: '2026-10-20' })];
    const { response, awaiting } = await load();
    expect(response.current).toMatchObject({ due: 0, withinTarget: 0, unanswered: 0, medianDays: null });
    expect(awaiting).toHaveLength(0);
    // The next report, dated after it was sent, is the one that is timed.
    requests = [request({ firstVisitDay: '2026-10-20', visitDays: '2026-10-20,2026-12-05' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 0, medianDays: 34 });
  });
});

describe('the lists of problems', () => {
  const rows = (count: number, extra: Row) => Array.from({ length: count }, (_, n) => ({ locationId: `${Object.keys(extra)[0]}-${n}`, dateResponded: '2026-12-01', ...extra }));
  it('does not let many sewer problems push out mosquitoes', async () => {
    findings = [...rows(600, { obstructed: true }), ...rows(3, { mosquitoesSeen: 'Larvae' })];
    const { findings: shown, truncated } = await load();
    expect(shown.filter(row => row.mosquitoesSeen)).toHaveLength(3);
    expect(shown.filter(row => row.obstructed)).toHaveLength(500);
    expect(truncated).toBe(true);
  });
  it("keeps the structure's own location apart from the request's address", async () => {
    findings = [{ locationId: 'far', dateResponded: '2026-12-01', obstructed: true, structureType: 'Catch basin', location: '200 Main Street', locationOfSewer: '100 Main Street' }];
    expect((await load()).findings[0]).toMatchObject({ location: '200 Main Street', locationOfSewer: '100 Main Street', structure: 'Catch basin' });
  });
  it('shows a place with both once, newest first', async () => {
    findings = [{ locationId: 'both', dateResponded: '2026-12-01', obstructed: true, mosquitoesSeen: 'Larvae' }, { locationId: 'new', dateResponded: '2026-12-09', mosquitoesSeen: 'Adults' }];
    expect((await load()).findings.map(row => row.locationId)).toEqual(['new', 'both']);
  });
});

describe('the Bait eaten bars', () => {
  const bars = async (days: 30 | 90 | 180 | 365) => {
    const { baitBy, baitWeeks } = await loadPestecDashboard(days, now);
    return { baitBy, starts: baitWeeks.map(bar => bar.week), sql: queries.find(query => query.includes('date_trunc'))! };
  };
  it('are weeks for 30 and 90 days', async () => {
    bait = [{ week: '2026-12-07', baitEaten: '1-25%', n: 2 }];
    for (const days of [30, 90] as const) {
      queries = [];
      const { baitBy, starts, sql } = await bars(days);
      expect([baitBy, starts]).toEqual(['week', ['2026-12-07', '2026-12-14', '2026-12-21']]);
      expect(sql).toContain("date_trunc('week'");
    }
  });
  it('are months for 6 and 12 months, by the day Pestec responded', async () => {
    bait = [{ week: '2026-10-01', baitEaten: '1-25%', n: 2 }];
    for (const days of [180, 365] as const) {
      queries = [];
      const { baitBy, starts, sql } = await bars(days);
      expect([baitBy, starts]).toEqual(['month', ['2026-10-01', '2026-11-01', '2026-12-01']]);
      expect(sql).toContain("date_trunc('month'");
    }
  });
});
