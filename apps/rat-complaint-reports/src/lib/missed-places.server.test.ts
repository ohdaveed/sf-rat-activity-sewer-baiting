/// <reference types="bun-types/test" />
import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real query, in SQLite's words, against pretend rows.
let db: Database;
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query, params }: { query: string; params: string[] }) => ({
      rows: db.query(query.replace(/::(text|uuid)/g, '').replaceAll('json_agg', 'json_group_array').replaceAll('json_build_object', 'json_object').replace('$1', '?1')).all(params[0]!),
    }),
  },
}));
const { loadStillMissed } = await import('./missed-places.server');

type Request = { status?: string; sent?: string | null; closeReason?: string; previous?: string; source?: string; linkExpires?: string };
function request(id: string, { status = 'Treated', sent = '2026-12-02', closeReason, previous, source, linkExpires }: Request = {}) {
  db.run('INSERT INTO "SewerBaitingRequests" VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?)', [id, status, sent, '2026-12-01', closeReason ?? null, previous ?? null, source ?? null, '1 Main St', linkExpires ?? null]);
}
function place(id: string, on: string[], location: string, pests = '["Rats"]', exactSpot: string | null = null) {
  db.run('INSERT INTO "ActivityAreas" VALUES (?, ?, ?, NULL, NULL, ?, ?, NULL, ?)', [id, 'Catch basin', location, pests, '[]', exactSpot]);
  for (const key of on) db.run('INSERT INTO "ActivityAreasSewerBaitingRequests" VALUES (?, ?)', [id, key]);
}
function report(on: string, places: Record<string, string>, visitType = 'Pulse baiting') {
  const visit = `v${Math.random()}`;
  db.run('INSERT INTO "PestecTreatmentVisits" VALUES (?, ?)', [visit, visitType]);
  db.run('INSERT INTO "PestecTreatmentVisitsSewerBaitingRequests" VALUES (?, ?)', [visit, on]);
  for (const [location, treated] of Object.entries(places)) {
    const id = `l${Math.random()}`;
    db.run('INSERT INTO "PestecTreatmentLocations" VALUES (?, ?, ?, ?)', [id, 'Catch basin', location, treated]);
    db.run('INSERT INTO "PestecTreatmentLocationsPestecTreatmentVisits" VALUES (?, ?)', [id, visit]);
  }
}

beforeEach(() => {
  db = new Database(':memory:');
  db.run(`CREATE TABLE "SewerBaitingRequests" (id TEXT, "pestecStatus" TEXT, "sentToPestecAt" TEXT, created_at TEXT, "closeReason" TEXT, "previousRequestId" TEXT, "sourceType" TEXT, "locationOfSewer" TEXT, "crossStreet" TEXT, "zipCode" TEXT, "exactSpot" TEXT, "pestecLinkExpiresAt" TEXT);
    CREATE TABLE "PestecTreatmentVisits" (id TEXT, "visitType" TEXT);
    CREATE TABLE "ActivityAreas" (id TEXT, "treatmentPoint" TEXT, location TEXT, "crossStreet" TEXT, "zipCode" TEXT, "pestsObserved" TEXT, "signsObserved" TEXT, "otherActivity" TEXT, "exactSpot" TEXT);
    CREATE TABLE "ActivityAreasSewerBaitingRequests" ("activityAreasId" TEXT, "sewerBaitingRequestsId" TEXT);
    CREATE TABLE "PestecTreatmentVisitsSewerBaitingRequests" ("pestecTreatmentVisitsId" TEXT, "sewerBaitingRequestsId" TEXT);
    CREATE TABLE "PestecTreatmentLocations" (id TEXT, "structureType" TEXT, location TEXT, treated TEXT);
    CREATE TABLE "PestecTreatmentLocationsPestecTreatmentVisits" ("pestecTreatmentLocationsId" TEXT, "pestecTreatmentVisitsId" TEXT)`);
});
/** A request with one place baited and one not. */
function partly(id: string, extra: Request = {}) {
  request(id, extra);
  place(`${id}-a`, [id], '1 Main St');
  place(`${id}-b`, [id], '2 Main St');
  report(id, { '1 Main St': 'Baited', '2 Main St': 'Not baited' });
}

describe('the requests with places still to decide on', () => {
  it('counts the places Pestec did not bait', async () => {
    partly('r1');
    request('r2', { source: 'Catch basin' });
    report('r2', { '1 Main St': 'Baited' });
    expect(await loadStillMissed()).toEqual([{ requestId: 'r1', missed: 1 }]);
  });
  it('counts a place baited on a later visit as done', async () => {
    partly('r1');
    report('r1', { '2 Main St': 'Baited' });
    expect(await loadStillMissed()).toEqual([]);
  });
  it('matches exact spots, and does not count an inspection as an answer', async () => {
    request('r1');
    place('a', ['r1'], '1 Main St', undefined, 'NW corner');
    place('b', ['r1'], '1 Main St', undefined, 'SE corner');
    report('r1', { '1 Main St — NW corner': 'Not baited', '1 Main St — SE corner': 'Not baited' }, 'Inspection only');
    report('r1', { '1 Main St — NW corner': 'Baited', 'Main and Oak': 'Baited' });
    expect(await loadStillMissed()).toEqual([]);
    report('r1', { '1 Main St — SE corner': 'Not baited' });
    expect(await loadStillMissed()).toEqual([{ requestId: 'r1', missed: 1 }]);
  });
  it('leaves out settled, unsent and unfinished requests', async () => {
    partly('r1', { closeReason: 'Paved over' });
    partly('r2', { sent: null });
    partly('r3', { status: 'Could not treat' });
    expect(await loadStillMissed()).toEqual([]);
  });
  it('clears once the second request is really sent', async () => {
    partly('r1');
    request('r2', { status: 'Awaiting Pestec', previous: 'r1', sent: null });
    expect(await loadStillMissed()).toHaveLength(1);
    db.run(`UPDATE "SewerBaitingRequests" SET "sentToPestecAt" = '2026-12-20' WHERE id = 'r2'`);
    expect(await loadStillMissed()).toEqual([]);
  });
  it('skips activity Pestec already had when the first request was sent again later', async () => {
    // First sent November 20. The link keeps that date, 120 days before it ends.
    request('r0', { status: 'Closed', sent: '2026-12-15T18:00:00Z', linkExpires: '2027-03-20T18:00:00Z' });
    request('r1');
    place('a', ['r1'], '1 Main St');
    place('b', ['r0', 'r1'], '2 Main St');
    report('r1', { '1 Main St': 'Baited' });
    expect(await loadStillMissed()).toEqual([]);
  });
  it('skips activity Pestec already had and reports of other pests, but not on a second request', async () => {
    request('r0', { status: 'Closed', sent: '2026-11-20' });
    request('r1');
    place('a', ['r1'], '1 Main St');
    place('b', ['r0', 'r1'], '2 Main St');
    place('c', ['r1'], '3 Main St', '["Mosquitoes"]');
    report('r1', { '1 Main St': 'Baited' });
    expect(await loadStillMissed()).toEqual([]);
    db.run(`UPDATE "SewerBaitingRequests" SET "previousRequestId" = 'r0' WHERE id = 'r1'`);
    expect(await loadStillMissed()).toEqual([{ requestId: 'r1', missed: 1 }]);
  });
});
