/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real rules for activity and requests whose place changes, against pretend rows.
type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};
let testRecipient = false;
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
const matches = (row: Row, filters: Row = {}) => Object.entries(filters).every(([key, value]) => (value && typeof value === 'object' ? true : [row[key]].flat().includes(value)));
const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    findOne: async ({ id, filters }: { id?: string; filters?: Row }) => structuredClone(rows().find(row => (id ? row.id === id : matches(row, filters)))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: structuredClone(rows().filter(row => matches(row, filters))) }),
    bulkCreate: async ({ records }: { records: Row[] }) => { const made = records.map((record, index) => ({ id: `${name}-new-${rows().length + index}`, ...record })); rows().push(...made); return { records: made }; },
    update: async ({ id, record }: { id: string; record: Row }) => Object.assign(rows().find(row => row.id === id) ?? {}, record),
    delete: async ({ id }: { id: string }) => { tables[name] = rows().filter(row => row.id !== id); },
  };
};
const sql = async ({ query, params }: { query: string; params?: unknown[] }) => ({
  rows: query.includes('FROM "ActivityAreas" a')
    ? tables.activityAreas!.map(row => ({ pestsObserved: ['Rats'], signsObserved: ['Burrows'], sentRequests: 0, openRequestId: null, ...row, inspectionId: 'i1', locationRecordId: 'l1' }))
    : query.includes('UPPER(TRIM("complaintId"))') ? tables.complaints!.filter(row => row.complaintId === params?.[0])
    : query.includes('autonumber_id') ? [{ autonumber_id: 7 }]
    : query.includes('FROM "Locations" WHERE id >') ? tables.locations
      : query.includes('FROM "RequestSupport" s') ? (tables.supportRows ?? []) : [],
});
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({ zite: new Proxy({} as Row, { get: (_, name: string) => (name === 'sql' ? sql : name === 'auth' ? { findAllUsers: async () => ({ records: [] }) } : table(name)) }) }));
const { createLocationForComplaint, linkComplaintToLocation, saveAreaAtItsPlace, suggestForComplaint } = await import('./locations.server');
const { loadSupportLinks } = await import('./support-links.server');
const { canCover } = await import('./source-request');

const user = { id: 'u1', email: 'tech@sfdph.org' };
const A1 = '00000000-0000-4000-8000-000000000001';
const old = { location: '100 Main St', crossStreet: null, zipCode: '94105', latitude: 37.79, longitude: -122.39, locationType: 'Residential' };
const area = () => tables.activityAreas![0]!;
const request = () => tables.sewerBaitingRequests![0]!;

beforeEach(() => {
  testRecipient = false;
  tables = {
    emailRecipients: [{ recipientType: 'Pestec', get email() { return testRecipient ? 'tester@sfdph.org' : 'crew@pestecipm.com'; } }],
    locations: [
      { id: 'l1', locationId: 'L-1', kind: 'Property', address: '100 Main St', latitude: 37.79, longitude: -122.39 },
      { id: 'l2', locationId: 'L-2', kind: 'Property', address: '900 Pine St', latitude: 37.76, longitude: -122.42 },
    ],
    inspections: [{ id: 'i1', locationRecord: ['l1'] }],
    activityAreas: [{ id: A1, ...old, inspection: ['i1'], groupKey: 'g', dateObserved: '2026-12-20', treatmentPoint: 'Burrow' }],
  };
});

describe('activity whose address or pin is changed', () => {
  const save = (change: Row) => saveAreaAtItsPlace(area() as never, { ...old, ...change } as never, user);
  const filedAt = () => tables.inspections!.find(row => row.id === [area().inspection].flat()[0])?.locationRecord[0] ?? null;

  it('stays when nothing moved, or only the spelling or a few feet changed', async () => {
    for (const change of [{}, { details: 'x' }, { location: '100 Main Street' }, { latitude: 37.7902 }]) {
      expect(await save(change)).toBeNull();
      expect(filedAt()).toBe('l1');
    }
  });
  it('goes under the location at its new address, and leaves no empty visit behind', async () => {
    expect(await save({ location: '900 Pine St', latitude: 37.76, longitude: -122.42 })).toEqual({ address: '900 Pine St' });
    expect(filedAt()).toBe('l2');
    expect(area()).toMatchObject({ location: '900 Pine St', latitude: 37.76 });
    expect(tables.inspections!.some(row => row.id === 'i1')).toBe(false);
  });
  it('stays where it is when mosquitoes in a catch basin move to another address, because Review would not list it', async () => {
    Object.assign(area(), { pestsObserved: ['Mosquitoes'], signsObserved: [], treatmentPoint: 'None', standingWaterSource: 'Catch basin' });
    expect(await save({ location: '900 Pine St', latitude: 37.76, longitude: -122.42 })).toEqual({ address: '100 Main St', stayed: true });
    area().standingWaterSource = 'Bucket';
    area().location = '100 Main St';
    expect(await save({ location: '900 Pine St', latitude: 37.76, longitude: -122.42 })).toEqual({ address: '900 Pine St' });
  });
  it('gets a new location when nothing is near', async () => {
    expect(await save({ location: '5 Far Ave', latitude: 37.72, longitude: -122.48 })).toEqual({ address: '5 Far Ave' });
    expect(tables.locations).toHaveLength(3);
  });
  it('waits for a supervisor when its new place is not clear', async () => {
    expect(await save({ location: '104 Main St' })).toEqual({ address: '' });
    expect(area().inspection).toBeNull();
    // Only the pin moved far, onto another address.
    area().inspection = ['i2'];
    area().location = '100 Main St';
    tables.inspections = [{ id: 'i2', locationRecord: ['l1'] }];
    expect(await save({ latitude: 37.76, longitude: -122.42 })).toEqual({ address: '' });
  });
  it('stays findable at its old location when Review would not list it', async () => {
    for (const extra of [{ treatmentPoint: 'None' }, { pestsObserved: ['Mosquitoes'], signsObserved: [] }]) {
      Object.assign(area(), old, { treatmentPoint: 'Burrow', pestsObserved: ['Rats'], signsObserved: ['Burrows'], ...extra });
      expect(await save({ location: '104 Main St' })).toEqual({ address: '100 Main St', stayed: true });
      expect(filedAt()).toBe('l1');
      expect(area().location).toBe('104 Main St');
    }
    // It still moves when the new place is clear.
    expect(await save({ location: '900 Pine St', latitude: 37.76, longitude: -122.42 })).toEqual({ address: '900 Pine St' });
  });
  it('goes by the signs in this edit, not the ones saved before', async () => {
    Object.assign(area(), { pestsObserved: ['Mosquitoes'], signsObserved: [] });
    expect(await save({ location: '104 Main St', pestsObserved: ['Rats'], signsObserved: ['Burrows'] })).toEqual({ address: '' });
  });
  it('keeps "No activity found" with its visit', async () => {
    Object.assign(area(), { noActivityObserved: true });
    expect(await save({ location: '104 Main St' })).toBeNull();
    expect(filedAt()).toBe('l1');
    expect(area().location).toBe('104 Main St');
  });
  it('keeps a visit other activity still uses, or one staff numbered', async () => {
    tables.activityAreas!.push({ id: 'a2', inspection: ['i1'] });
    await save({ location: '104 Main St' });
    expect(tables.inspections).toHaveLength(1);
    tables.activityAreas!.pop();
    Object.assign(area(), old, { inspection: ['i1'] });
    tables.inspections![0]!.externalInspectionNumber = 'EXT-1';
    await save({ location: '104 Main St' });
    expect(tables.inspections).toHaveLength(1);
  });
});

describe('a complaint whose address is corrected', () => {
  const complaint = () => tables.complaints![0]!;
  beforeEach(() => { tables.complaints = [{ id: 'c1', complaintId: '420151', locationId: '777', address: '5 Elm St', latitude: 37.75, longitude: -122.4, locationRecord: ['l1'] }]; tables.locations![0]!.legacyId = '777'; });

  it('gets a new location at the new address, once', async () => {
    const made = await createLocationForComplaint(complaint() as never, user);
    expect(made).toMatchObject({ address: '5 Elm St' });
    expect(complaint().locationRecord).toEqual([made.id]);
    // The answer was lost, so the button is pressed again.
    expect((await createLocationForComplaint(complaint() as never, user)).id).toBe(made.id);
    Object.assign(complaint(), { address: '7 Fir St' });
    expect(await createLocationForComplaint(complaint() as never, user)).toMatchObject({ address: '7 Fir St' });
    expect(tables.locations!.map(row => row.address)).toEqual(['100 Main St', '900 Pine St', '5 Elm St', '7 Fir St']);
  });
  it('is offered the location already at its new address', async () => {
    Object.assign(complaint(), { address: '900 Pine Street' });
    expect((await suggestForComplaint(complaint() as never)).map(item => [item.id, item.reason])).toEqual([['l2', 'address']]);
  });
  it('does not take a drain or vault along when it is linked', async () => {
    const at = { complaint: ['c1'], inspection: null };
    tables.activityAreas = [{ ...area(), ...at, id: 'burrow' }, { ...area(), ...at, id: 'basin', treatmentPoint: 'Catch basin' }];
    await linkComplaintToLocation(complaint() as never, tables.locations![0] as never);
    expect(tables.activityAreas!.map(row => Boolean(row.inspection))).toEqual([true, false]);
  });
  it('leaves mosquitoes in a catch basin or vault out when the complaint is linked, but not other water', async () => {
    tables.complaints = [{ id: 'c9' }];
    tables.activityAreas = ['Catch basin', 'PG&E vault', 'Bucket'].map((standingWaterSource, index) => ({ id: `m${index}`, ...old, complaint: ['c9'], groupKey: 'g', dateObserved: '2026-12-20', treatmentPoint: 'None', standingWaterSource }));
    await linkComplaintToLocation(tables.complaints[0] as never, tables.locations![0] as never);
    expect(tables.activityAreas.map(row => Boolean(row.inspection))).toEqual([false, false, true]);
  });
});

describe('a request that was only test sent', () => {
  const supportRow = { id: 's1', covered: true, activityId: 'a1', requestId: 'r1', requestNumber: 'SBR-1', pestecStatus: 'Awaiting Pestec', sentToPestecAt: null, demoSentAt: '2026-12-20T18:00:00Z', baited: false };
  const start = (extra: Row = {}) => {
    tables.sewerBaitingRequests = [{ id: 'r1', requestedBy: ['u1'], status: 'Not sent', demoSentAt: '2026-12-20T18:00:00Z', ...extra }];
    tables.requestSupport = [{ id: 's1', request: ['r1'], activity: ['a1'] }];
    tables.pestecTreatmentVisits = [{ id: 'v1', baitingRequest: ['r1'], source: 'Link form' }, { id: 'v2', baitingRequest: ['r2'], source: 'Link form' }];
    tables.pestecTreatmentLocations = [{ id: 'p1', visit: ['v1'], baitingRequest: ['r1'] }, { id: 'p2', visit: ['v2'], baitingRequest: ['r2'] }];
    tables.supportRows = [supportRow];
  };
  it('covers activity while emails are tests, and not after', async () => {
    start();
    expect((await loadSupportLinks()).map(canCover)).toEqual([false]);
    testRecipient = true;
    expect((await loadSupportLinks()).map(canCover)).toEqual([true]);
    tables.supportRows = [{ ...supportRow, sentToPestecAt: '2026-12-21T18:00:00Z' }];
    testRecipient = false;
    expect((await loadSupportLinks()).map(canCover)).toEqual([true]);
  });
});
