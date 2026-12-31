/// <reference types="bun-types/test" />
/// <reference types="bun-types/sqlite" />
import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real summary against pretend rows.
let rows: Array<Record<string, unknown>> = [];
let asked = '';
mock.module('zitejs/db', () => ({ zite: { sql: async ({ query }: { query: string }) => { asked = query; return { rows }; } } }));
const { loadQueuePestecSummaries } = await import('./queue-pestec.server');

const now = new Date('2026-12-22T20:00:00Z');
const row = (extra = {}) => ({ complaintId: 'c1', pestecStatus: 'Awaiting Pestec', sentToPestecAt: '2026-11-18T18:00:00Z', demoSentAt: null, acknowledgedAt: null, emailFirstOpenedAt: null, firstVisitDay: null, visitCount: 0, unreviewed: 0, baited: false, ...extra });
const summary = async (extra = {}) => { rows = [row(extra)]; return (await loadQueuePestecSummaries(['c1'], now)).get('c1')!; };

beforeEach(() => { rows = []; });

describe('the Pestec state on the Complaints page', () => {
  it('shows only Overdue when a request is both overdue and not confirmed', async () => {
    expect(await summary()).toMatchObject({ state: 'Overdue', needsAttention: true });
  });
  it('shows Not confirmed after 2 business days without confirmation', async () => {
    expect(await summary({ sentToPestecAt: '2026-12-16T18:00:00Z' })).toMatchObject({ state: 'Not confirmed', needsAttention: true });
    expect(await summary({ sentToPestecAt: '2026-12-16T18:00:00Z', acknowledgedAt: '2026-12-17T18:00:00Z' })).toMatchObject({ state: 'Awaiting Pestec', needsAttention: false });
  });
  it('never shows a closed request as late', async () => {
    expect(await summary({ pestecStatus: 'Closed' })).toMatchObject({ state: 'Closed', needsAttention: false });
  });
});

describe('a request that has to be sent again', () => {
  it('needs attention until it is resent or closed', async () => {
    const quiet = { sentToPestecAt: '2026-12-21T18:00:00Z', acknowledgedAt: '2026-12-21T19:00:00Z' };
    expect(await summary(quiet)).toMatchObject({ needsAttention: false });
    expect(await summary({ ...quiet, needsResend: true })).toMatchObject({ state: 'Awaiting Pestec', needsAttention: true });
    expect(await summary({ ...quiet, needsResend: true, pestecStatus: 'Closed' })).toMatchObject({ needsAttention: false });
    expect(asked).toContain('r."needsResend"');
  });
});

describe('the reports still to review', () => {
  it('counts every report that is not Reviewed, flagged ones included', async () => {
    await summary();
    // The count happens in the database, so run its own condition over one report of each status.
    const condition = /FILTER \(WHERE (.*)\) AS "unreviewed"/.exec(asked)![1]!.replaceAll('v."reviewStatus"', 'column1');
    const counted = new Database(':memory:').query(`SELECT column1 AS status FROM (VALUES (NULL), ('New'), ('Reviewed'), ('Needs follow-up')) WHERE ${condition}`).all();
    expect(counted).toEqual([{ status: null }, { status: 'New' }, { status: 'Needs follow-up' }]);
  });
});
