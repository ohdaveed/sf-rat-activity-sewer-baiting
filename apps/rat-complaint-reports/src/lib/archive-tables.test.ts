/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import {
  ARCHIVE_LINK_COLUMNS, ARCHIVE_LINK_TABLES, ARCHIVE_TABLES, archiveParams, fromArchiveRecord, fromArchiveRow, toArchiveSql,
} from './archive-tables';

const sql = (query: string) => toArchiveSql(query);
const clean = (query: string) => {
  const { sql: out, warnings } = sql(query);
  expect(warnings).toEqual([]);
  return out;
};

describe('the map to the Archive tables', () => {
  it('gives every table its own Archive table', () => {
    const targets = Object.values(ARCHIVE_TABLES).map(table => table.to);
    expect(new Set(targets).size).toBe(targets.length);
    expect(Object.keys(ARCHIVE_TABLES)).toHaveLength(14);
  });
  it('points every link at a table that is in the map', () => {
    for (const table of Object.values(ARCHIVE_TABLES)) for (const target of Object.values(table.links)) expect(ARCHIVE_TABLES[target]).toBeDefined();
  });
  it('never renames two fields of a table to the same field', () => {
    for (const table of Object.values(ARCHIVE_TABLES)) expect(new Set(Object.values(table.rename)).size).toBe(Object.keys(table.rename).length);
  });
  it('has a link table and both id columns for every link', () => {
    expect(Object.keys(ARCHIVE_LINK_TABLES)).toHaveLength(17);
    expect(new Set(Object.values(ARCHIVE_LINK_COLUMNS)).size).toBe(Object.keys(ARCHIVE_LINK_COLUMNS).length);
  });
});

describe('a table call sent to an Archive table', () => {
  const requests = ARCHIVE_TABLES.sewerBaitingRequests;
  it('renames fields in filters, sort, fields and matchOn', () => {
    expect(archiveParams(requests, {
      filters: { requestedBy: 'u1', status: { in: ['Not sent'] }, createdAt: { gte: '2026-12-01' } },
      sort: [{ field: 'createdAt', direction: 'desc' }, { field: 'closeReason', direction: 'asc' }],
      fields: ['requestedBy', 'pestecTreatmentVisits', 'status'],
      matchOn: ['submissionKey'],
      limit: 5,
    })).toEqual({
      filters: { requestedByApp: 'u1', status: { in: ['Not sent'] }, firstCreatedAt: { gte: '2026-12-01' } },
      sort: [{ field: 'firstCreatedAt', direction: 'desc' }, { field: 'closeReasonApp', direction: 'asc' }],
      fields: ['requestedByApp', 'archivePestecTreatmentVisits', 'status'],
      matchOn: ['submissionKey'],
      limit: 5,
    });
  });
  it('asks for the kept creation time whenever createdAt is asked for', () => {
    expect(archiveParams(requests, { fields: ['status', 'createdAt'] })).toEqual({ fields: ['status', 'createdAt', 'firstCreatedAt'] });
  });
  it('renames the fields of the records it writes and leaves the values alone', () => {
    expect(archiveParams(ARCHIVE_TABLES.pestecTreatmentLocations, { record: { treated: 'Baited', baitPlaced: 2, visit: ['v1'], location: 'x' } }))
      .toEqual({ record: { treatedApp: 'Baited', baitPlacedApp: 2, visit: ['v1'], location: 'x' } });
    expect(archiveParams(ARCHIVE_TABLES.complaintNotes, { records: [{ note: 'a', author: ['u1'] }], matchOn: ['submissionKey'] }))
      .toEqual({ records: [{ noteApp: 'a', authorApp: ['u1'] }], matchOn: ['submissionKey'] });
  });
  it('sends Request Batches and Request Support to their Archive tables', () => {
    expect(ARCHIVE_TABLES.requestBatches.to).toBe('archiveRequestBatches');
    expect(archiveParams(ARCHIVE_TABLES.requestBatches, { fields: ['sewerBaitingRequests'] })).toEqual({ fields: ['archiveBaitingRequests'] });
    expect(archiveParams(ARCHIVE_TABLES.activityAreas, { filters: { requestSupport: 's1' } })).toEqual({ filters: { archiveRequestSupport: 's1' } });
  });
});

describe('a record read from an Archive table', () => {
  it('comes back under the names the code uses, with the app field winning over the imported one', () => {
    const read = fromArchiveRecord(ARCHIVE_TABLES.pesticideApplications, {
      id: 'p1', amount: 4, amountApp: 0.25, unit: 'Blocks', unitApp: 'blocks', product: 'Imported', productApp: 'Contrac', location: 'x',
    });
    expect(read).toEqual({ id: 'p1', amount: 0.25, unit: 'blocks', product: 'Contrac', location: 'x' } as never);
  });
  it('hides the imported value when the app field is empty, as on the rows that came with the import', () => {
    expect(fromArchiveRecord(ARCHIVE_TABLES.complaintNotes, { id: 'n1', note: ['Follow-up'], noteApp: null })).toEqual({ id: 'n1', note: null } as never);
  });
  it('names the other side of a link as before', () => {
    expect(fromArchiveRecord(ARCHIVE_TABLES.complaints, { id: 'c1', archiveActivityAreas: ['a1'], archiveBaitingRequests: [] }))
      .toEqual({ id: 'c1', activityAreas: ['a1'], sewerBaitingRequests: [] } as never);
  });
  it('shows when the record was first made, not when it was copied', () => {
    expect(fromArchiveRecord(ARCHIVE_TABLES.complaints, { id: 'c1', createdAt: '2026-12-27T13:00:00Z', firstCreatedAt: '2026-12-20T08:00:00Z' }).createdAt).toBe('2026-12-20T08:00:00Z');
    expect(fromArchiveRecord(ARCHIVE_TABLES.complaints, { id: 'c2', createdAt: '2026-12-26T03:41:00Z', firstCreatedAt: null }).createdAt).toBe('2026-12-26T03:41:00Z');
  });
  it('gives SQL rows their old column names back', () => {
    expect<Record<string, unknown>>(fromArchiveRow({ id: 'p1', product: 'Imported', productApp: 'Contrac', activityAreas1Id: 'a1', total: 2 }))
      .toEqual({ id: 'p1', product: 'Contrac', activityAreasId: 'a1', total: 2 });
  });
});

describe('SQL sent to the Archive tables', () => {
  it('swaps tables, link tables and their id columns', () => {
    expect(clean(`SELECT c.id FROM "Complaints" c JOIN "ComplaintsSewerBaitingRequests" cl ON cl."complaintsId" = c.id JOIN "SewerBaitingRequests" r ON r.id = cl."sewerBaitingRequestsId"`))
      .toBe(`SELECT c.id FROM "Complaints1" c JOIN "Complaints1SewerBaitingRequests1" cl ON cl."complaints1Id" = c.id JOIN "SewerBaitingRequests1" r ON r.id = cl."sewerBaitingRequests1Id"`);
    expect(clean(`SELECT 1 FROM "ActivityAreasTreatmentFailures" af JOIN "TreatmentFailures" f ON f.id = af."treatmentFailuresId"`))
      .toBe(`SELECT 1 FROM "ActivityAreas1TreatmentFailuresMosquitoes1" af JOIN "TreatmentFailuresMosquitoes1" f ON f.id = af."treatmentFailuresMosquitoes1Id"`);
    expect(clean(`SELECT "sourceLocationsId"::text AS id FROM "LocationsLocations" WHERE "targetLocationsId" = $1::uuid`))
      .toBe(`SELECT "sourceLocations1Id"::text AS id FROM "Locations1Locations1" WHERE "targetLocations1Id" = $1::uuid`);
  });
  it('reads the app field behind an alias, quoted or not', () => {
    expect(clean(`SELECT p.product, p."registrationNumber" AS registration, p.amount::float8, a.details AS d, a."addedBy"->>0 AS who FROM "PesticideApplications" p JOIN "ActivityAreas" a ON true WHERE p.location = $1`))
      .toBe(`SELECT p."productApp", p."registrationNumberApp" AS registration, p."amountApp"::float8, a."detailsApp" AS d, a."addedBy"->>0 AS who FROM "PesticideApplications1" p JOIN "ActivityAreas1" a ON true WHERE p.location = $1`);
  });
  it('gives each table its own fields: Status is renamed on notices only', () => {
    expect(clean(`SELECT c.status, f.status, r.status FROM "Complaints" c, "TreatmentFailures" f, "SewerBaitingRequests" r`))
      .toBe(`SELECT c.status, f."statusApp", r.status FROM "Complaints1" c, "TreatmentFailuresMosquitoes1" f, "SewerBaitingRequests1" r`);
  });
  it('rewrites a bare field name when the SELECT reads one table', () => {
    expect(clean(`SELECT id, "status", COALESCE("resolutionNote", '') AS note FROM "TreatmentFailures" WHERE "sentAt" IS NULL ORDER BY "status"`))
      .toBe(`SELECT id, "statusApp", COALESCE("resolutionNoteApp", '') AS note FROM "TreatmentFailuresMosquitoes1" WHERE "sentAtApp" IS NULL ORDER BY "statusApp"`);
  });
  it('keeps the time a record was first made', () => {
    expect(clean(`SELECT r.id, r.created_at AS "createdAt" FROM "SewerBaitingRequests" r WHERE r.created_at >= $1::date ORDER BY r.created_at DESC`))
      .toBe(`SELECT r.id, COALESCE(r."firstCreatedAt", r.created_at) AS "createdAt" FROM "SewerBaitingRequests1" r WHERE COALESCE(r."firstCreatedAt", r.created_at) >= $1::date ORDER BY COALESCE(r."firstCreatedAt", r.created_at) DESC`);
    expect(clean(`SELECT id FROM "Complaints" WHERE UPPER(TRIM("complaintId")) = UPPER($1) ORDER BY created_at, id`))
      .toBe(`SELECT id FROM "Complaints1" WHERE UPPER(TRIM("complaintId")) = UPPER($1) ORDER BY COALESCE("firstCreatedAt", created_at), id`);
    expect(clean(`SELECT COALESCE(a."loggedAt", a.created_at) AS at FROM "ActivityAreas" a`))
      .toBe(`SELECT COALESCE(a."loggedAt", COALESCE(a."firstCreatedAt", a.created_at)) AS at FROM "ActivityAreas1" a`);
  });
  it('keeps the column name of a created_at that is selected as it is', () => {
    expect(clean(`SELECT id, created_at FROM "Locations" WHERE id = $1`)).toBe(`SELECT id, COALESCE("firstCreatedAt", created_at) AS created_at FROM "Locations1" WHERE id = $1`);
    expect(clean(`SELECT l.created_at, l.id FROM "Locations" l`)).toBe(`SELECT COALESCE(l."firstCreatedAt", l.created_at) AS created_at, l.id FROM "Locations1" l`);
  });
  it('leaves strings, output names and other tables alone', () => {
    const query = `SELECT u."name" AS "status", json_build_object('status', 'c.created_at "Complaints"') AS note FROM "ziteUsers" u WHERE u.id = $1`;
    expect(clean(query)).toBe(query);
    expect(clean(`SELECT 1 FROM "Supervisors" WHERE LOWER(TRIM("email")) = $1 LIMIT 1`)).toBe(`SELECT 1 FROM "Supervisors" WHERE LOWER(TRIM("email")) = $1 LIMIT 1`);
  });
  it('reads an alias in the SELECT it belongs to, also when another SELECT reuses the letter', () => {
    expect(clean(`SELECT l."addedBy", (SELECT COUNT(*) FROM "ComplaintsLocations" l WHERE l."locationsId" = x.id) AS n FROM "Locations" x JOIN "Locations" l ON l.id = x.id`))
      .toBe(`SELECT l."addedByApp", (SELECT COUNT(*) FROM "Complaints1Locations1" l WHERE l."locations1Id" = x.id) AS n FROM "Locations1" x JOIN "Locations1" l ON l.id = x.id`);
    expect(clean(`SELECT f.status FROM "TreatmentFailures" f WHERE EXISTS (SELECT 1 FROM "ActivityAreas" a WHERE a.id = $1 AND f."sentAt" > a.created_at)`))
      .toBe(`SELECT f."statusApp" FROM "TreatmentFailuresMosquitoes1" f WHERE EXISTS (SELECT 1 FROM "ActivityAreas1" a WHERE a.id = $1 AND f."sentAtApp" > COALESCE(a."firstCreatedAt", a.created_at))`);
  });
  it('does not take a subquery or a WITH name for a table', () => {
    expect(clean(`WITH recent AS (SELECT f.id, f.status AS status FROM "TreatmentFailures" f) SELECT r.status, r.id FROM recent r JOIN (SELECT v.id FROM "PestecTreatmentVisits" v) p ON p.id = r.id`))
      .toBe(`WITH recent AS (SELECT f.id, f."statusApp" AS status FROM "TreatmentFailuresMosquitoes1" f) SELECT r.status, r.id FROM recent r JOIN (SELECT v.id FROM "PestecTreatmentVisits1" v) p ON p.id = r.id`);
  });
  it('treats each SELECT of a UNION on its own, and ORDER BY after it as output names', () => {
    expect(clean(`SELECT p.id, p."appliedAt" AS "appliedAt" FROM "PesticideApplications" p UNION ALL SELECT a.id, a."loggedAt" FROM "ActivityAreas" a ORDER BY "appliedAt", id`))
      .toBe(`SELECT p.id, p."appliedAtApp" AS "appliedAt" FROM "PesticideApplications1" p UNION ALL SELECT a.id, a."loggedAt" FROM "ActivityAreas1" a ORDER BY "appliedAt", id`);
    expect(clean(`SELECT "sentAt" FROM "TreatmentFailures" UNION SELECT "appliedAt" FROM "PesticideApplications"`))
      .toBe(`SELECT "sentAtApp" FROM "TreatmentFailuresMosquitoes1" UNION SELECT "appliedAtApp" FROM "PesticideApplications1"`);
  });
  it('is not confused by FROM inside a function', () => {
    expect(clean(`SELECT EXTRACT(EPOCH FROM f."sentAt") AS s, "status" FROM "TreatmentFailures" f`))
      .toBe(`SELECT EXTRACT(EPOCH FROM f."sentAtApp") AS s, "statusApp" FROM "TreatmentFailuresMosquitoes1" f`);
  });
  it('says so when it cannot tell which table a bare field belongs to', () => {
    const joined = sql(`SELECT "status" FROM "TreatmentFailures" f JOIN "ActivityAreas" a ON true`);
    expect(joined.sql).toContain('SELECT "status" FROM');
    expect(joined.warnings).toHaveLength(1);
    expect(sql(`SELECT created_at FROM "Complaints" c JOIN "Locations" l ON true`).warnings).toHaveLength(1);
    expect(sql(`SELECT autonumber_id FROM "Locations" WHERE id = $1`).warnings[0]).toContain('recordSerial');
  });
});

describe('every live file reaches the database through db.server', () => {
  // A file that imports Zite's client directly would keep using the old tables after the switch.
  it('has no direct import of the client outside db.server.ts', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = fileURLToPath(new URL('../../../..', import.meta.url));
    const direct: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && entry.name !== 'db.server.ts'
          && /^import (?!type\b)[^;]*from ['"]zitejs\/db['"]/m.test(readFileSync(path, 'utf8'))) direct.push(path.slice(root.length).replace(/^[\\/]/, ''));
      }
    };
    for (const dir of ['apps/rat-complaint-reports/src', 'apps/pestec-treatment-report/src', 'automations/monthly-sf-pesticide-report/src', 'automations/weekday-waiting-summary/src']) walk(join(root, dir));
    expect(direct).toEqual([]);
  });
});
