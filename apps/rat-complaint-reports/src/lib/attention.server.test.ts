/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

// Runs the real count against pretend rows.
let rows: Array<Record<string, unknown>> = [];
let failureRows: Array<Record<string, unknown>> = [];
let listed: Array<{ email: string; recipientType: string }> = [];
let supervisors: Array<{ email: string }> = [];
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => ({ rows: query.includes('"TreatmentFailures"') ? failureRows : query.includes('r."sentToPestecAt" AS') ? rows : [] }),
    auth: { findAllUsers: async () => ({ records: [] }) },
    emailRecipients: { findAll: async ({ filters }: { filters: { recipientType: string } }) => ({ records: listed.filter(record => record.recipientType === filters.recipientType) }) },
    supervisors: { findAll: async () => ({ records: supervisors }) },
  },
}));
const { loadRequestCounts, loadSummaryRecipients, loadWaitingCounts } = await import('./attention.server');

const row = (extra = {}) => ({ id: 'r1', sentToPestecAt: new Date('2026-12-01T18:00:00Z'), emailFirstOpenedAt: null, acknowledgedAt: null, pestecStatus: 'Awaiting Pestec', firstVisitDay: null, hasComplaint: false, ...extra });

describe('the request counts', () => {
  it('reads dates, empty values and the complaint link from the database', async () => {
    rows = [row(), row({ acknowledgedAt: '2026-12-02T18:00:00Z', hasComplaint: true }), row({ firstVisitDay: '2026-12-05', pestecStatus: 'Could not treat' })];
    expect(await loadRequestCounts(new Date('2026-12-24T18:00:00Z'))).toEqual({ overdue: 2, notConfirmed: 1, late: 2, couldNotTreat: 1, withoutComplaint: 2 });
  });
});

const failure = (extra = {}) => ({ id: 'a1', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], recordId: null, status: null, ...extra });

describe('everything waiting', () => {
  it('counts only failures still to send, and leaves out the count of requests with no complaint', async () => {
    rows = [];
    failureRows = [failure(), failure({ recordId: 'f1', status: 'Waiting' }), failure({ recordId: 'f2', status: 'Sent' }), failure({ recordId: 'f3', status: 'Waiting', mosquitoLifeStage: ['Adults'] })];
    expect(await loadWaitingCounts(new Date('2026-12-24T18:00:00Z'))).toEqual({ toReview: 0, failures: 2, overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0 });
  });
});

describe('who the weekday summary goes to', () => {
  it('reads the Daily summary list, and every supervisor while it is unset', async () => {
    supervisors = [{ email: 'boss@sfdph.org' }];
    listed = [{ email: 'replies@sfdph.org', recipientType: 'Pestec replies' }];
    expect(await loadSummaryRecipients()).toEqual(['boss@sfdph.org']);
    listed.push({ email: 'daily@sfdph.org', recipientType: 'Daily summary' });
    expect(await loadSummaryRecipients()).toEqual(['daily@sfdph.org']);
  });
  it('fails out loud when there is nobody to send to', async () => {
    listed = [];
    supervisors = [];
    await expect(loadSummaryRecipients()).rejects.toThrow('nobody to go to');
  });
});
