/// <reference types="bun-types/test" />
/// <reference types="bun-types/sqlite" />
import { Database } from 'bun:sqlite';
import { describe, expect, it, mock } from 'bun:test';

// Runs the real count against pretend rows.
let rows: Array<Record<string, unknown>> = [];
let failureRows: Array<Record<string, unknown>> = [];
let listed: Array<{ email: string; recipientType: string }> = [];
let supervisors: Array<{ email: string }> = [];
let db: Database | null = null;
/** The real request query, in SQLite's words. */
const fromDatabase = (query: string) => db!.query(query.replace(/::(text|uuid)/g, '').replace(/to_char\((MIN\([^)]*\)), 'YYYY-MM-DD'\)/, '$1').replace('$1', '?1')).all('');
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => ({ rows: query.includes('"TreatmentFailures"') ? failureRows : query.includes('r."sentToPestecAt" AS') ? (db ? fromDatabase(query) : rows) : [] }),
    auth: { findAllUsers: async () => ({ records: [] }) },
    emailRecipients: { findAll: async ({ filters }: { filters: { recipientType: string } }) => ({ records: listed.filter(record => record.recipientType === filters.recipientType) }) },
    supervisors: { findAll: async () => ({ records: supervisors }) },
  },
}));
const { loadRequestCounts, loadSummaryRecipients, loadWaitingCounts } = await import('./attention.server');

const row = (extra = {}) => ({ id: 'r1', sentToPestecAt: new Date('2026-12-01T18:00:00Z'), emailFirstOpenedAt: null, acknowledgedAt: null, pestecStatus: 'Awaiting Pestec', firstVisitDay: null, unreviewed: 0, hasComplaint: false, ...extra });

describe('the request counts', () => {
  it('reads dates, empty values and the complaint link from the database', async () => {
    rows = [row(), row({ acknowledgedAt: '2026-12-02T18:00:00Z', hasComplaint: true }), row({ firstVisitDay: '2026-12-05', pestecStatus: 'Could not treat' })];
    expect(await loadRequestCounts(new Date('2026-12-24T18:00:00Z'))).toEqual({ overdue: 2, notConfirmed: 1, late: 2, couldNotTreat: 1, withoutComplaint: 2 });
  });
});

type Pretend = { status?: string; sent?: boolean; demo?: boolean; reviews?: Array<string | null>; complaints?: boolean[] };

/** Fills an empty database: each request with its reports' review statuses and its complaints' archived flags. */
function pretend(...requests: Pretend[]) {
  db = new Database(':memory:');
  db.run(`CREATE TABLE "SewerBaitingRequests" (id TEXT, "pestecStatus" TEXT, "sentToPestecAt" TEXT, "demoSentAt" TEXT, "acknowledgedAt" TEXT, "emailFirstOpenedAt" TEXT);
    CREATE TABLE "PestecTreatmentVisits" (id TEXT, "dateResponded" TEXT, "reviewStatus" TEXT);
    CREATE TABLE "PestecTreatmentVisitsSewerBaitingRequests" ("sewerBaitingRequestsId" TEXT, "pestecTreatmentVisitsId" TEXT);
    CREATE TABLE "Complaints" (id TEXT, archived INTEGER);
    CREATE TABLE "ComplaintsSewerBaitingRequests" ("sewerBaitingRequestsId" TEXT, "complaintsId" TEXT)`);
  requests.forEach(({ status = 'Treated', sent = true, demo = false, reviews = [], complaints = [] }, index) => {
    const id = `r${index}`;
    db!.run('INSERT INTO "SewerBaitingRequests" VALUES (?, ?, ?, ?, NULL, NULL)', [id, status, sent ? '2026-12-01T18:00:00Z' : null, demo ? '2026-12-01T18:00:00Z' : null]);
    reviews.forEach((review, visit) => {
      db!.run('INSERT INTO "PestecTreatmentVisits" VALUES (?, ?, ?)', [`${id}v${visit}`, '2026-12-05', review]);
      db!.run('INSERT INTO "PestecTreatmentVisitsSewerBaitingRequests" VALUES (?, ?)', [id, `${id}v${visit}`]);
    });
    complaints.forEach((archived, complaint) => {
      db!.run('INSERT INTO "Complaints" VALUES (?, ?)', [`${id}c${complaint}`, archived ? 1 : 0]);
      db!.run('INSERT INTO "ComplaintsSewerBaitingRequests" VALUES (?, ?)', [id, `${id}c${complaint}`]);
    });
  });
}

describe('reports still to review on requests with no complaint', () => {
  const now = new Date('2026-12-24T18:00:00Z');
  const none = { overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, withoutComplaint: 0 };
  const count = async (...requests: Pretend[]) => {
    pretend(...requests);
    try { return await loadRequestCounts(now); } finally { db = null; }
  };

  it('counts a flagged or new report on a finished request', async () => {
    expect(await count({ reviews: ['Needs follow-up'] })).toEqual({ ...none, withoutComplaint: 1 });
    expect(await count({ reviews: ['New'] })).toEqual({ ...none, withoutComplaint: 1 });
    expect(await count({ reviews: [null] })).toEqual({ ...none, withoutComplaint: 1 });
    expect(await count({ status: 'Closed', reviews: ['Reviewed', 'New'] })).toEqual({ ...none, withoutComplaint: 1 });
    expect(await count({ reviews: ['New'], complaints: [true] })).toEqual({ ...none, withoutComplaint: 1 });
  });
  it('leaves out reviewed reports and requests the complaint queue can list', async () => {
    expect(await count({ reviews: ['Reviewed'] })).toEqual(none);
    expect(await count({ reviews: ['New'], complaints: [false] })).toEqual(none);
    expect(await count({ reviews: ['Needs follow-up'], complaints: [true, false] })).toEqual(none);
  });
  it('counts a request once, however many reports and complaints it joins', async () => {
    expect(await count({ reviews: ['New', 'New'], complaints: [true, true] })).toEqual({ ...none, withoutComplaint: 1 });
  });
  it('counts a request that was never sent only while Pestec results lists its report', async () => {
    expect(await count({ sent: false, reviews: ['New'] })).toEqual({ ...none, withoutComplaint: 1 });
    for (const status of ['Awaiting Pestec', 'Could not treat', 'Treated']) expect(await count({ sent: false, status, reviews: ['Reviewed'] })).toEqual(none);
    expect(await count({ sent: false, demo: true, status: 'Awaiting Pestec' })).toEqual(none);
  });
  it('counts a sent request that Pestec answered but did not finish', async () => {
    expect(await count({ status: 'Responded', reviews: ['Reviewed'] })).toEqual({ ...none, withoutComplaint: 1 });
    expect(await count({ status: 'Could not treat', reviews: ['Reviewed'] })).toEqual({ ...none, couldNotTreat: 1, withoutComplaint: 1 });
    // Reviewed but still marked as awaiting: no Pestec results tab lists it.
    expect(await count({ status: 'Awaiting Pestec', reviews: ['Reviewed'] })).toEqual(none);
  });
});

const failure = (extra = {}) => ({ id: 'a1', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], recordId: null, status: null, ...extra });

describe('everything waiting', () => {
  it('counts only failures still to send, and leaves out the count of requests with no complaint', async () => {
    rows = [];
    failureRows = [failure(), failure({ recordId: 'f1', status: 'Waiting' }), failure({ recordId: 'f2', status: 'Sent' }), failure({ recordId: 'f3', status: 'Waiting', mosquitoLifeStage: ['Adults'] })];
    expect(await loadWaitingCounts(new Date('2026-12-24T18:00:00Z'))).toEqual({ toReview: 0, failures: 2, overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, missedPlaces: 0 });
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
