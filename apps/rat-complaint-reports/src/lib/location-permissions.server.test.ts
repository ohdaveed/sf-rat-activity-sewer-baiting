/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Who may change a location or a visit's number, run against pretend rows.
type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};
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
const sql = async ({ query }: { query: string }) => ({ rows: query.includes('FROM "Locations" WHERE id >') ? tables.locations! : [] });
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({ zite: new Proxy({} as Row, { get: (_, name: string) => (name === 'sql' ? sql : name === 'auth' ? { findAllUsers: async () => ({ records: [] }) } : table(name)) }) }));
const { saveInspectionNumber, updateLocationRecord } = await import('./locations.server');

const ana = { id: 'ana', email: 'ana@sfdph.org', name: 'Ana' };
const ben = { id: 'ben', email: 'ben@sfdph.org', name: 'Ben' };
const boss = { id: 'boss', email: 'boss@sfdph.org', name: 'Boss' };
const HERE = { latitude: 37.76, longitude: -122.42 };
const row = (name: string, id: string) => tables[name]!.find(item => item.id === id)!;

beforeEach(() => {
  tables = {
    locations: [
      { id: 'main', locationId: 'L-1001', kind: 'Property', address: '100 Main St', ...HERE, addedBy: ['cal'] },
    ],
    inspections: [{ id: 'v1', locationRecord: ['main'], technician: ['ana'], dateObserved: '2026-12-20' }],
  };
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

describe('editing a location after the database\'s kind names changed', () => {
  const supervisor = { id: 'boss', isSupervisor: true };
  const basin = { id: 'basin', locationId: 'L-1002', kind: 'Street/Sidewalk', address: 'Main St', ...HERE, nearbyLocations: ['main'], addedBy: ['cal'] };

  it('keeps a street location a street location, with its nearby addresses', async () => {
    tables.locations!.push({ ...basin });
    await updateLocationRecord({ id: 'basin', kind: 'Street spot', address: 'Main St at 1st St', ...HERE, nearbyIds: ['main'], otherNearbyAddresses: '102 Main St' }, supervisor);
    expect(row('locations', 'basin')).toMatchObject({ kind: 'Street/Sidewalk', address: 'Main St at 1st St', nearbyLocations: ['main'], otherNearbyAddresses: '102 Main St' });
  });

  it('leaves the option as it is when a page from before the four types saves the same kind', async () => {
    tables.locations!.push({ ...basin, kind: 'Treewell ' });
    row('locations', 'main').kind = 'City Owned Property';
    await updateLocationRecord({ id: 'basin', kind: 'Street spot', address: 'Main St', ...HERE, nearbyIds: [] }, supervisor);
    await updateLocationRecord({ id: 'main', kind: 'Property', address: '101 Main St', ...HERE, nearbyIds: [] }, supervisor);
    expect(row('locations', 'basin').kind).toBe('Treewell ');
    expect(row('locations', 'main').kind).toBe('City Owned Property');
  });

  it('changes the type inside the same kind, and keeps the nearby addresses', async () => {
    tables.locations!.push({ ...basin });
    row('locations', 'main').kind = 'Private Property';
    await updateLocationRecord({ id: 'basin', kind: 'Street spot', type: 'Tree well', address: 'Main St', ...HERE, nearbyIds: ['main'] }, supervisor);
    await updateLocationRecord({ id: 'main', kind: 'Property', type: 'City-owned property', address: '101 Main St', ...HERE, nearbyIds: [] }, supervisor);
    expect(row('locations', 'basin')).toMatchObject({ kind: 'Treewell', nearbyLocations: ['main'] });
    expect(row('locations', 'main').kind).toBe('City Owned Property');
  });

  it('leaves the stored name alone when the type did not change', async () => {
    tables.locations!.push({ ...basin, kind: 'Treewell ' });
    await updateLocationRecord({ id: 'basin', kind: 'Street spot', type: 'Tree well', address: 'Main St', ...HERE, nearbyIds: [] }, supervisor);
    expect(row('locations', 'basin').kind).toBe('Treewell ');
  });

  it('saves the name the table uses when a property is changed to a street location', async () => {
    tables.locations!.push({ ...basin });
    row('locations', 'main').kind = 'Private Property';
    await updateLocationRecord({ id: 'main', kind: 'Street spot', address: 'Main St', ...HERE, nearbyIds: [] }, supervisor);
    expect(row('locations', 'main').kind).toBe('Street/Sidewalk');
  });
});
