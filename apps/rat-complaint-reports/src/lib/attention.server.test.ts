/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

// Runs the real count against pretend rows.
let rows: Array<Record<string, unknown>> = [];
mock.module('zitejs/db', () => ({ zite: { sql: async () => ({ rows }) } }));
const { loadRequestCounts } = await import('./attention.server');

const row = (extra = {}) => ({ id: 'r1', sentToPestecAt: new Date('2026-12-01T18:00:00Z'), emailFirstOpenedAt: null, acknowledgedAt: null, pestecStatus: 'Awaiting Pestec', firstVisitDay: null, hasComplaint: false, ...extra });

describe('the request counts', () => {
  it('reads dates, empty values and the complaint link from the database', async () => {
    rows = [row(), row({ acknowledgedAt: '2026-12-02T18:00:00Z', hasComplaint: true }), row({ firstVisitDay: '2026-12-05', pestecStatus: 'Could not treat' })];
    expect(await loadRequestCounts(new Date('2026-12-24T18:00:00Z'))).toEqual({ overdue: 2, notConfirmed: 1, late: 2, couldNotTreat: 1, withoutComplaint: 2 });
  });
});
