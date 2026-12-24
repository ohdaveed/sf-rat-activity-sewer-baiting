/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real summary against pretend rows.
let rows: Array<Record<string, unknown>> = [];
mock.module('zitejs/db', () => ({ zite: { sql: async () => ({ rows }) } }));
const { loadQueuePestecSummaries } = await import('./queue-pestec.server');

const now = new Date('2026-12-22T20:00:00Z');
const row = (extra = {}) => ({ complaintId: 'c1', pestecStatus: 'Awaiting Pestec', sentToPestecAt: '2026-12-02T18:00:00Z', demoSentAt: null, acknowledgedAt: null, emailFirstOpenedAt: null, firstVisitDay: null, visitCount: 0, unreviewed: 0, baited: false, ...extra });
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
