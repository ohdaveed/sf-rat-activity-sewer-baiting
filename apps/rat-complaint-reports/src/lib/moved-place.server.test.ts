/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real save code for corrected addresses and pins, and who may change a location, against pretend rows.
type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};
let supervisors: string[] = [];
const matches = (row: Row, filters: Row = {}) => Object.entries(filters).every(([key, value]) => [row[key] ?? []].flat().includes(value));
const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    findOne: async ({ id, filters }: { id?: string; filters?: Row }) => rows().find(row => (id ? row.id === id : matches(row, filters))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: rows().filter(row => matches(row, filters)) }),
    bulkCreate: async ({ records }: { records: Row[] }) => ({ records: records.map(record => { const made = { id: `${name}-${rows().length + 1}`, ...record }; rows().push(made); return made; }) }),
    delete: async ({ id }: { id: string }) => { tables[name] = rows().filter(row => row.id !== id); },
    update: async ({ id, record }: { id: string; record: Row }) => Object.assign(rows().find(row => row.id === id) ?? {}, record),
  };
};
const sql = async ({ query, params }: { query: string; params: any[] }) => {
  if (query.includes('"Supervisors"')) return { rows: supervisors.includes(params[0]) ? [{}] : [] };
  if (query.includes('autonumber_id')) return { rows: [{ autonumber_id: 30 }] };
  if (query.includes('FROM "ActivityAreas" a')) return { rows: tables.activityAreas!.map(item => ({ ...item, complaintIds: [], complaintNumbers: [], sentRequests: 0, openRequestId: null })) };
  return { rows: query.includes('FROM "Locations" WHERE id >') ? tables.locations!.filter(row => !row.archived) : [] };
};
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({ zite: new Proxy({} as Row, { get: (_, name: string) => (name === 'sql' ? sql : name === 'auth' ? { findAllUsers: async () => ({ records: [] }) } : table(name)) }) }));
const { updateBaitingRequestRecord } = await import('./baiting.server');
const { correctArea } = await import('./activity-area.server');
const { saveInspectionNumber, updateLocationRecord } = await import('./locations.server');

const ana = { id: 'ana', email: 'ana@sfdph.org', name: 'Ana' };
const ben = { id: 'ben', email: 'ben@sfdph.org', name: 'Ben' };
const boss = { id: 'boss', email: 'boss@sfdph.org', name: 'Boss' };
const HERE = { latitude: 37.76, longitude: -122.42 };
const FAR = { latitude: 37.78, longitude: -122.42 };
// Review's lookup takes only real ids.
const A1 = '00000000-0000-4000-8000-0000000000a1';
const row = (name: string, id: string) => tables[name]!.find(item => item.id === id)!;

beforeEach(() => {
  supervisors = [boss.email];
  tables = {
    locations: [
      { id: 'main', locationId: 'L-1001', kind: 'Property', address: '100 Main St', ...HERE, addedBy: ['cal'] },
      { id: 'pier', locationId: 'L-1002', kind: 'Property', address: '9 Pier Rd', ...FAR, addedBy: ['cal'] },
    ],
    complaints: [{ id: 'c1', assignedInspector: ['ana'], address: '100 Main St' }],
    inspections: [{ id: 'v1', locationRecord: ['main'], technician: ['ana'], dateObserved: '2026-12-20' }],
    activityAreas: [{
      id: A1, complaint: ['c1'], inspection: ['v1'], addedBy: ['ana'], groupKey: 'g1', submissionKey: 'pin-1', location: '100 Main St', ...HERE, dateObserved: '2026-12-20', loggedAt: '2026-12-20T18:00:00.000Z',
      treatmentPoint: 'Burrow', pestsObserved: ['Rats'], signsObserved: ['Droppings'], signLevels: '{"Droppings":"High"}', activityLevel: 'High',
    }],
    sewerBaitingRequests: [{
      id: 'r1', requestedBy: ['ana'], locationRecord: ['main'], sourceType: 'Catch basin', exactSpot: 'NW corner', locationOfSewer: '100 Main St', ...HERE,
      status: 'Sent to Pestec', sentToPestecAt: '2026-12-20T18:00:00Z', pestecStatus: 'Awaiting Pestec', pestsObserved: ['Rats'],
    }],
  };
});

describe('correcting where activity was', () => {
  const save = (extra: Row = {}) => correctArea({
    complaintId: 'c1', areaId: A1, location: '100 Main St', locationType: 'Residential', ...HERE, signsObserved: ['Droppings'], signLevels: { Droppings: 'High' }, activityLevel: 'High', photos: [], ...extra,
  } as Parameters<typeof correctArea>[0], ana);
  const filedUnder = () => row('inspections', row('activityAreas', A1).inspection?.[0])?.locationRecord[0];

  it('moves it to the location at the new address, and removes the empty visit', async () => {
    const saved = await save({ location: '9 Pier Rd', ...FAR });
    expect(filedUnder()).toBe('pier');
    expect(tables.inspections!.some(item => item.id === 'v1')).toBe(false);
    expect(saved.placeNote).toBe('It’s now under L-1002, 9 Pier Rd.');
  });
  it('keeps the old visit when it has other activity or a number', async () => {
    row('inspections', 'v1').externalInspectionNumber = '555';
    await save({ location: '9 Pier Rd', ...FAR });
    expect(row('inspections', 'v1')).toBeDefined();
  });
  it('makes a location when nothing is close by, not the one its pin first made', async () => {
    row('locations', 'main').submissionKey = 'pin-1';
    await save({ location: '7 Hill St', latitude: 37.74, longitude: -122.45 });
    expect(row('locations', filedUnder())).toMatchObject({ address: '7 Hill St', latitude: 37.74 });
  });
  it('goes to Review when the place is not clear', async () => {
    const saved = await save({ location: '200 Main St' });
    expect(filedUnder()).toBeUndefined();
    expect(saved.placeNote).toBe('A supervisor will choose its location in Review.');
  });
  it('stays where it is when Review would never show it', async () => {
    row('activityAreas', A1).treatmentPoint = 'None';
    const saved = await save({ location: '200 Main St' });
    expect(filedUnder()).toBe('main');
    expect(saved.placeNote).toBe('It’s still under L-1001, 100 Main St. You can move it on that location’s page.');
  });
  it('is not moved by a change to the signs', async () => {
    const saved = await save({ details: 'By the gate' });
    expect(row('activityAreas', A1).inspection).toEqual(['v1']);
    expect(saved.placeNote).toBe('');
  });
});

describe('correcting where a request goes', () => {
  const save = (extra: Row = {}) => updateBaitingRequestRecord({
    id: 'r1', locationOfSewer: '100 Main St', ...HERE, dateActivityObserved: '2026-12-20', observedRodentActivity: [], pestsObserved: ['Rats'], cockroachesInCatchBasin: false, ...extra,
  } as Parameters<typeof updateBaitingRequestRecord>[0], ana);
  const moved = { locationOfSewer: '7 Hill St', latitude: 37.74, longitude: -122.45 };

  it('asks for the exact spot again instead of keeping the old one', async () => {
    await expect(save(moved)).rejects.toThrow('Say where exactly');
    expect(row('sewerBaitingRequests', 'r1').locationOfSewer).toBe('100 Main St');
    expect(tables.locations).toHaveLength(2);
  });
  it('saves the new spot and moves to a location there', async () => {
    await save({ ...moved, exactSpot: 'SE corner' });
    const request = row('sewerBaitingRequests', 'r1');
    expect(request).toMatchObject({ exactSpot: 'SE corner', needsResend: true });
    expect(row('locations', request.locationRecord[0])).toMatchObject({ address: '7 Hill St', kind: 'Street spot' });
  });
  it('uses a street spot that is already there', async () => {
    tables.locations!.push({ id: 'corner', kind: 'Street spot', address: 'Hill St and Oak St', latitude: 37.74, longitude: -122.45 });
    await save({ ...moved, exactSpot: 'SE corner' });
    expect(row('sewerBaitingRequests', 'r1').locationRecord).toEqual(['corner']);
  });
  it('changes neither when the place stays the same', async () => {
    await save({ additionalInformation: 'Bring a ladder' });
    expect(row('sewerBaitingRequests', 'r1')).toMatchObject({ exactSpot: 'NW corner', locationRecord: ['main'] });
  });
  it('keeps the location when only the address wording is corrected', async () => {
    await save({ locationOfSewer: '102 Main St', exactSpot: 'NW corner' });
    expect(row('sewerBaitingRequests', 'r1').locationRecord).toEqual(['main']);
  });
});

describe('who can change a location or a visit’s number', () => {
  const as = (user: Row) => ({ id: user.id as string, isSupervisor: user === boss });
  const edit = (user: Row) => updateLocationRecord({ id: 'main', kind: 'Property', address: '101 Main St', ...HERE, nearbyIds: [] }, as(user));
  const number = (user: Row) => saveInspectionNumber('v1', '777', as(user));

  it('refuses a technician who has nothing to do with it', async () => {
    await expect(edit(ben)).rejects.toThrow('Only someone who added or visited this location');
    await expect(number(ben)).rejects.toThrow('Only the technician who made this visit');
    expect(row('locations', 'main').address).toBe('100 Main St');
    expect(row('inspections', 'v1').externalInspectionNumber).toBeUndefined();
  });
  it('lets a technician who visited, whoever added it, and supervisors', async () => {
    for (const user of [ana, { ...ben, id: 'cal' }, boss]) { row('locations', 'main').address = '100 Main St'; await edit(user); expect(row('locations', 'main').address).toBe('101 Main St'); }
    for (const user of [ana, boss]) { await number(user); expect(row('inspections', 'v1').externalInspectionNumber).toBe('777'); }
  });
});
