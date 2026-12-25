/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real dashboard loader against pretend rows. The database's own work is answered by the wording of each query.
type Row = Record<string, unknown>;
let requests: Row[] = [];
let findings: Row[] = [];
let queries: string[] = [];
const isSewerProblem = (row: Row) => Boolean(row.obstructed);
mock.module('zitejs/db', () => ({ zite: { sql: async ({ query }: { query: string }) => {
  queries.push(query);
  if (query.includes('AS "firstVisitDay"')) return { rows: requests };
  if (!query.includes('AS "locationId"')) return { rows: [] };
  const where = query.slice(query.lastIndexOf('WHERE'));
  const wanted = findings.filter(row => (where.includes('obstructed') && isSewerProblem(row)) || (where.includes('mosquitoesSeen') && row.mosquitoesSeen));
  return { rows: wanted.slice(0, Number(/LIMIT (\d+)/.exec(query)![1])) };
} } }));
const { loadPestecDashboard } = await import('./pestec-dashboard.server');

const now = new Date('2026-12-22T20:00:00Z');
const load = () => loadPestecDashboard(90, now);
const request = (extra: Row): Row => ({ requestId: 'r1', pestecStatus: 'Treated', sentToPestecAt: '2026-11-01T18:00:00Z', pestecLinkExpiresAt: '2027-03-01T18:00:00Z', firstVisitDay: null, visitDays: extra.firstVisitDay ?? null, ...extra });

beforeEach(() => { requests = []; findings = []; queries = []; });

describe('how fast Pestec answered', () => {
  it('counts a late report as late after the request is sent again', async () => {
    requests = [request({ firstVisitDay: '2026-11-21' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 0, medianDays: 20 });
    // Sent again on December 1, ten days after the report.
    requests = [request({ firstVisitDay: '2026-11-21', sentToPestecAt: '2026-12-01T18:00:00Z' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 0, medianDays: 20 });
  });
  it('goes by the last send for a report that came after it', async () => {
    requests = [request({ firstVisitDay: '2026-12-05', sentToPestecAt: '2026-12-01T18:00:00Z' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 1, medianDays: 4 });
  });
  it('leaves out a report dated before the request was first sent', async () => {
    requests = [request({ firstVisitDay: '2026-10-20' })];
    const { response, awaiting } = await load();
    expect(response.current).toMatchObject({ due: 0, withinTarget: 0, unanswered: 0, medianDays: null });
    expect(awaiting).toHaveLength(0);
    // The next report, dated after it was sent, is the one that is timed.
    requests = [request({ firstVisitDay: '2026-10-20', visitDays: '2026-10-20,2026-11-21' })];
    expect((await load()).response.current).toMatchObject({ due: 1, withinTarget: 0, medianDays: 20 });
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
  it('shows a place with both once, newest first', async () => {
    findings = [{ locationId: 'both', dateResponded: '2026-12-01', obstructed: true, mosquitoesSeen: 'Larvae' }, { locationId: 'new', dateResponded: '2026-12-09', mosquitoesSeen: 'Adults' }];
    expect((await load()).findings.map(row => row.locationId)).toEqual(['new', 'both']);
  });
});
