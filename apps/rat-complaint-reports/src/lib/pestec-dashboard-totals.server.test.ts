/// <reference types="bun-types/test" />
/// <reference types="bun-types/sqlite" />
import { Database } from 'bun:sqlite';
import { expect, it, mock } from 'bun:test';

// Runs the real totals query, in SQLite's words, on a small pretend database.
const db = new Database(':memory:');
db.run(`CREATE TABLE "SewerBaitingRequests" (id TEXT, "sentToPestecAt" TEXT);
  CREATE TABLE "PestecTreatmentVisits" (id TEXT, "dateResponded" TEXT);
  CREATE TABLE "PestecTreatmentVisitsSewerBaitingRequests" ("sewerBaitingRequestsId" TEXT, "pestecTreatmentVisitsId" TEXT);
  CREATE TABLE "PestecTreatmentLocationsPestecTreatmentVisits" ("pestecTreatmentVisitsId" TEXT, "pestecTreatmentLocationsId" TEXT);
  CREATE TABLE "PestecTreatmentLocations" (id TEXT, "baitEaten" TEXT)`);
mock.module('zitejs/db', () => ({ zite: { sql: async ({ query, params }: { query: string; params?: string[] }) => ({
  rows: query.includes('AS "unsentVisits"') ? db.query(onlyBaitCounts(query).replace(/::date/g, '').replace(/\$(\d)/g, '?$1')).all(...(params ?? [])) : [],
}) } }));
/** The counts of sewer and mosquito problems aren't tested here, and one needs a Postgres JSON operator. */
const onlyBaitCounts = (query: string) => query.replace(/AS heavy,[\s\S]*?(FROM "PestecTreatmentLocations")/, 'AS heavy $1');
const { loadPestecDashboard } = await import('./pestec-dashboard.server');

const visit = (id: string, sent: boolean, baitEaten: Array<string | null>) => {
  db.run('INSERT INTO "SewerBaitingRequests" VALUES (?, ?)', [`r-${id}`, sent ? '2026-12-01' : null]);
  db.run('INSERT INTO "PestecTreatmentVisits" VALUES (?, ?)', [id, '2026-12-10']);
  db.run('INSERT INTO "PestecTreatmentVisitsSewerBaitingRequests" VALUES (?, ?)', [`r-${id}`, id]);
  baitEaten.forEach((eaten, index) => {
    db.run('INSERT INTO "PestecTreatmentLocations" (id, "baitEaten") VALUES (?, ?)', [`${id}-${index}`, eaten]);
    db.run('INSERT INTO "PestecTreatmentLocationsPestecTreatmentVisits" VALUES (?, ?)', [id, `${id}-${index}`]);
  });
};

it('counts an unsent report toward bait take only when it has a bait reading', async () => {
  visit('real', true, ['100%']);
  visit('test-no-reading', false, [null, 'Could not check']);
  visit('test-reading', false, ['100%', '50%']);
  const { current } = await loadPestecDashboard(90, new Date('2026-12-22T20:00:00Z'));
  expect(current).toMatchObject({ visits: 3, unsentVisits: 2, unsentRatedVisits: 1, rated: 3 });
});
