/// <reference types="bun-types/test" />
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

type Row = Record<string, unknown>;
type Call = { table: string; method: string; params: Row };

// A stand-in for Zite's client that writes down every call and answers from `answers`.
let calls: Call[] = [];
let answers: Record<string, (params: Row) => unknown> = {};
const fake = new Proxy({} as Row, {
  get: (_, table: string) => {
    const run = (method: string) => async (params: Row) => {
      calls.push({ table, method, params });
      const answer = answers[`${table}.${method}`];
      if (answer) return answer(params);
      return method === 'findAll' ? { records: [], hasMore: false } : method === 'bulkCreate' ? { success: true, records: [] } : undefined;
    };
    if (table === 'sql') return run('sql');
    if (table === 'auth') return { findAllUsers: run('findAllUsers') };
    return { findAll: run('findAll'), findOne: run('findOne'), create: run('create'), update: run('update'), delete: run('delete'), bulkCreate: run('bulkCreate') };
  },
});
mock.module('zitejs/db', () => ({ zite: fake }));
const { zite, forceArchiveTables, recordSerial, USE_ARCHIVE_TABLES } = await import('./db.server');
const db = zite as unknown as Record<string, Record<string, (params: Row) => Promise<any>>> & { sql: (params: Row) => Promise<any> };

const notFound = () => { throw Object.assign(new Error('Record not found'), { code: 'NOT_FOUND' }); };
const badLink = () => { throw Object.assign(new Error('Invalid linked record IDs: Invalid linked record IDs in field(s) [Complaint]'), { code: 'BAD_REQUEST' }); };
const sent = () => calls.map(call => `${call.table}.${call.method}`);

beforeEach(() => { calls = []; answers = {}; });
afterEach(() => forceArchiveTables(undefined));

describe('with the switch off', () => {
  it('is off in the code as merged', () => {
    expect(USE_ARCHIVE_TABLES).toBe(false);
  });
  it('passes every call to Zite untouched', async () => {
    await db.pesticideApplications.findAll({ filters: { product: 'Contrac' }, sort: [{ field: 'createdAt', direction: 'desc' }] });
    await db.sql({ query: 'SELECT p.product, p.created_at FROM "PesticideApplications" p', params: [] });
    expect(calls).toEqual([
      { table: 'pesticideApplications', method: 'findAll', params: { filters: { product: 'Contrac' }, sort: [{ field: 'createdAt', direction: 'desc' }] } },
      { table: 'sql', method: 'sql', params: { query: 'SELECT p.product, p.created_at FROM "PesticideApplications" p', params: [] } },
    ]);
  });
  it('numbers a record from the table counter', async () => {
    answers['sql.sql'] = () => ({ rows: [{ autonumber_id: 42, created_at: '2026-12-20T08:00:00Z' }] });
    expect(await recordSerial('locations', 'l1')).toEqual({ serial: 42, createdAt: '2026-12-20T08:00:00Z' });
    expect(calls[0].params.query).toBe('SELECT autonumber_id, created_at FROM "Locations" WHERE id = $1');
  });
});

describe('with the switch on', () => {
  beforeEach(() => forceArchiveTables(true));

  it('reads the Archive table and hands records back under the old names', async () => {
    answers['pesticideApplications1.findAll'] = () => ({ hasMore: false, records: [{ id: 'p1', product: 'Imported', productApp: 'Contrac', createdAt: '2026-12-27T13:00:00Z', firstCreatedAt: '2026-12-20T08:00:00Z' }] });
    const found = await db.pesticideApplications.findAll({ filters: { product: 'Contrac' }, sort: [{ field: 'createdAt', direction: 'desc' }], fields: ['product'] });
    expect(calls).toEqual([{ table: 'pesticideApplications1', method: 'findAll', params: { filters: { productApp: 'Contrac' }, sort: [{ field: 'firstCreatedAt', direction: 'desc' }], fields: ['productApp'] } }]);
    expect(found.records).toEqual([{ id: 'p1', product: 'Contrac', createdAt: '2026-12-20T08:00:00Z', firstCreatedAt: '2026-12-20T08:00:00Z' }]);
  });
  it('leaves Supervisors, Technician Profiles and the user list where they are', async () => {
    await db.supervisors.findAll({});
    await db.technicianProfiles.findOne({ id: 't1' });
    await db.auth.findAllUsers({});
    expect(sent()).toEqual(['supervisors.findAll', 'technicianProfiles.findOne', 'auth.findAllUsers']);
  });
  it('finds a record by the id it had in the old table (a link sent before the switch)', async () => {
    answers['sewerBaitingRequests1.findOne'] = params => (params.id === 'old' ? notFound() : params.id === 'new' ? { id: 'new', requestedByApp: ['u1'] } : { id: 'new' });
    expect(await db.sewerBaitingRequests.findOne({ id: 'old' })).toEqual({ id: 'new', requestedBy: ['u1'] });
    expect(calls.map(call => call.params)).toEqual([{ id: 'old' }, { filters: { copiedFromId: 'old' }, fields: ['copiedFromId'] }, { id: 'new' }]);
  });
  it('still says not found when no record has that id, old or new', async () => {
    answers['complaints1.findOne'] = params => (params.id ? notFound() : undefined);
    expect(db.complaints.findOne({ id: 'gone' })).rejects.toThrow('Record not found');
  });
  it('updates and deletes by an old id as well', async () => {
    answers['complaints1.update'] = params => (params.id === 'old' ? notFound() : { id: params.id, fields: { assignedInspectorApp: ['u1'] } });
    answers['complaints1.delete'] = params => (params.id === 'old' ? notFound() : { success: true, id: params.id });
    answers['complaints1.findOne'] = () => ({ id: 'new' });
    expect(await db.complaints.update({ id: 'old', record: { assignedInspector: ['u1'] } })).toEqual({ id: 'new', fields: { assignedInspector: ['u1'] } });
    expect(await db.complaints.delete({ id: 'old' })).toEqual({ success: true, id: 'new' });
    expect(calls.filter(call => call.method === 'update').map(call => call.params)).toEqual([{ id: 'old', record: { assignedInspectorApp: ['u1'] } }, { id: 'new', record: { assignedInspectorApp: ['u1'] } }]);
  });
  it('gives a new record its creation time', async () => {
    answers['complaintNotes1.create'] = params => ({ id: 'n1', ...(params.record as Row) });
    const made = await db.complaintNotes.create({ record: { note: 'Called back', complaint: ['c1'] } });
    const record = calls[0].params.record as Row;
    expect(Object.keys(record).sort()).toEqual(['complaint', 'firstCreatedAt', 'noteApp']);
    expect(Number.isNaN(Date.parse(String(record.firstCreatedAt)))).toBe(false);
    expect(made).toMatchObject({ id: 'n1', note: 'Called back', createdAt: record.firstCreatedAt });
  });
  it('moves a link that still holds an old id to the copy, when Zite refuses it', async () => {
    let tries = 0;
    answers['complaintNotes1.create'] = params => { tries += 1; return tries === 1 ? badLink() : { id: 'n1', ...(params.record as Row) }; };
    answers['complaints1.findAll'] = () => ({ records: [{ id: 'new-c', copiedFromId: 'old-c' }] });
    await db.complaintNotes.create({ record: { note: 'From a phone draft', complaint: ['old-c'] } });
    expect(sent()).toEqual(['complaintNotes1.create', 'complaints1.findAll', 'complaintNotes1.create']);
    expect(calls[1].params).toEqual({ filters: { copiedFromId: { in: ['old-c'] } }, fields: ['copiedFromId'], limit: 2000 });
    expect((calls[2].params.record as Row).complaint).toEqual(['new-c']);
  });
  it('passes the refusal on when no copy has that id', async () => {
    answers['complaintNotes1.create'] = badLink;
    expect(db.complaintNotes.create({ record: { note: 'x', complaint: ['nobody'] } })).rejects.toThrow('Invalid linked record IDs');
  });
  it('stamps only the records an upsert made, and keeps the time of the ones it found', async () => {
    answers['activityAreas1.bulkCreate'] = () => ({ success: true, records: [
      { id: 'kept', submissionKey: 'k1', firstCreatedAt: '2026-12-20T08:00:00Z', detailsApp: 'a' },
      { id: 'made', submissionKey: 'k2', firstCreatedAt: null, detailsApp: 'b' },
    ] });
    answers['activityAreas1.update'] = params => ({ id: params.id, fields: params.record });
    const done = await db.activityAreas.bulkCreate({ records: [{ submissionKey: 'k1', details: 'a' }, { submissionKey: 'k2', details: 'b' }], matchOn: ['submissionKey'] });
    expect(calls[0].params).toEqual({ records: [{ submissionKey: 'k1', detailsApp: 'a' }, { submissionKey: 'k2', detailsApp: 'b' }], matchOn: ['submissionKey'] });
    const updates = calls.filter(call => call.method === 'update');
    expect(updates.map(call => call.params.id)).toEqual(['made']);
    expect(done.records[0]).toMatchObject({ id: 'kept', details: 'a', createdAt: '2026-12-20T08:00:00Z' });
    expect(done.records[1]).toMatchObject({ id: 'made', details: 'b', createdAt: (updates[0].params.record as Row).firstCreatedAt });
  });
  it('stamps every record of a plain bulk create in the same call', async () => {
    answers['pestecTreatmentLocations1.bulkCreate'] = params => ({ success: true, records: (params.records as Row[]).map((record, at) => ({ id: `t${at}`, ...record })) });
    await db.pestecTreatmentLocations.bulkCreate({ records: [{ treated: 'Baited' }, { treated: 'Not baited' }] });
    expect(sent()).toEqual(['pestecTreatmentLocations1.bulkCreate']);
    for (const record of calls[0].params.records as Row[]) expect(Object.keys(record).sort()).toEqual(['firstCreatedAt', 'treatedApp']);
  });
  it('rewrites SQL and gives the rows their old column names', async () => {
    answers['sql.sql'] = () => ({ rowCount: 1, rows: [{ id: 'p1', productApp: 'Contrac', activityAreas1Id: 'a1' }] });
    const result = await db.sql({ query: 'SELECT p.id, p.product, ap."activityAreasId" FROM "PesticideApplications" p JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id WHERE p.id = $1', params: ['p1'] });
    expect(calls[0].params).toEqual({
      query: 'SELECT p.id, p."productApp", ap."activityAreas1Id" FROM "PesticideApplications1" p JOIN "ActivityAreas1PesticideApplications1" ap ON ap."pesticideApplications1Id" = p.id WHERE p.id = $1',
      params: ['p1'],
    });
    expect(result).toEqual({ rowCount: 1, rows: [{ id: 'p1', product: 'Contrac', activityAreasId: 'a1' }] });
  });
  it('carries the numbering on from the copied records', async () => {
    // 57 requests copied, the highest numbered SBR-2026-00019, sitting at 13 to 69 on the Archive counter. The next record is at 70.
    answers['sql.sql'] = () => ({ rows: [{ counter: 70, createdAt: '2027-01-20T18:00:00Z', counterBefore: 69, numberBefore: 19 }] });
    expect(await recordSerial('sewerBaitingRequests', 'r1')).toEqual({ serial: 20, createdAt: '2027-01-20T18:00:00Z' });
    expect(String(calls[0].params.query)).toContain('FROM "SewerBaitingRequests1" t WHERE t.id = $1');
    // Locations: L-1041 was the highest, so the next one is serial 42, shown as L-1042.
    answers['sql.sql'] = () => ({ rows: [{ counter: 44, createdAt: null, counterBefore: 43, numberBefore: 1041 }] });
    expect(await recordSerial('locations', 'l1')).toEqual({ serial: 42, createdAt: undefined });
    // No copied records at all: the counter itself.
    answers['sql.sql'] = () => ({ rows: [{ counter: 3, createdAt: null, counterBefore: 0, numberBefore: 1000 }] });
    expect((await recordSerial('locations', 'l2'))?.serial).toBe(3);
    answers['sql.sql'] = () => ({ rows: [] });
    expect(await recordSerial('requestBatches', 'gone')).toBeUndefined();
  });
});
