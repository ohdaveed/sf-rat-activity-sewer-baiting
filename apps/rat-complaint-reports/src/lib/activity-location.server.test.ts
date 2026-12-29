/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

// Runs the real rules for a pin that arrives without a location, against pretend rows.
type Row = Record<string, unknown>;
let locations: Row[] = [];
let listFails = false;
/** Option names the database no longer has. */
let refused: string[] = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({ zite: {
  sql: async ({ query }: { query: string }) => {
    if (query.includes('autonumber_id')) return { rows: [{ autonumber_id: 7 }] };
    if (listFails) throw new Error('No database');
    return { rows: locations };
  },
  locations: {
    findOne: async ({ id }: { id: string }) => locations.find(row => row.id === id),
    findAll: async ({ filters }: { filters: Row }) => ({ records: locations.filter(row => row.submissionKey === filters.submissionKey) }),
    bulkCreate: async ({ records }: { records: Row[] }) => { if (refused.includes(String(records[0]!.kind))) throw new Error('Invalid option'); const made = { ...records[0], id: 'made' }; locations.push(made); return { records: [made] }; },
    update: async () => ({}),
  },
} }));
const { locationForActivity, toLocationSummary } = await import('./locations.server');

const user = { id: 'u1', email: 'tech@sfdph.org' };
const pin = { submissionKey: 'pin-one-1', location: '100 Main St', latitude: 37.79, longitude: -122.39 };
const file = (extra: Row = {}, complaint?: Row) => locationForActivity({ ...pin, ...extra }, complaint as never, user);

beforeEach(() => {
  listFails = false;
  refused = [];
  locations = [{ id: 'loc1', locationId: '123951', kind: 'Property', address: '100 Main Street', latitude: 37.7901, longitude: -122.39 }];
});

describe('a pin that arrives without a location', () => {
  it('goes under the nearby location with its address', async () => {
    expect((await file())?.id).toBe('loc1');
    expect(locations).toHaveLength(1);
  });
  it.each(['Street/Sidewalk', 'Street spot'])('reads a street location saved as "%s" as a street location, not a property', stored => {
    expect(toLocationSummary({ id: 'spot1', kind: stored, address: 'Mission St' } as never).kind).toBe('Street spot');
  });
  it('waits in Review when it is not clear', async () => {
    expect(await file({ location: '5 Elm St' })).toBeNull();
    expect(await file({ treatmentPoint: 'Catch basin' })).toBeNull();
    expect(locations).toHaveLength(1);
  });
  it('treats mosquitoes in a catch basin or vault as their own location, and other water as the address', async () => {
    const mosquitoes = (standingWaterSource: string) => ({ treatmentPoint: 'None', standingWaterSource });
    expect(await file(mosquitoes('Catch basin'))).toBeNull();
    expect(await file(mosquitoes('PG&E vault, Bucket'))).toBeNull();
    expect((await file(mosquitoes('Bucket, Other: near, Catch basin')))?.id).toBe('loc1');
    locations = [];
    expect(await file(mosquitoes('Catch basin'))).toMatchObject({ kind: 'Street/Sidewalk' });
  });
  it('gets a new location when nothing is close by, and a retry reuses it', async () => {
    locations = [];
    expect(await file({ treatmentPoint: 'Catch basin' })).toMatchObject({ id: 'made', kind: 'Street/Sidewalk', address: '100 Main St' });
    expect((await file({ treatmentPoint: 'Catch basin' }))?.id).toBe('made');
    expect(locations).toHaveLength(1);
  });
  it('saves a burrow on the street as a tree well, and a drain as Street/Sidewalk', async () => {
    locations = [];
    expect(await file({ location: 'Mission St', treatmentPoint: 'Burrow' })).toMatchObject({ kind: 'Treewell' });
    locations = [];
    expect(await file({ location: 'Mission St', treatmentPoint: 'Catch basin' })).toMatchObject({ kind: 'Street/Sidewalk' });
  });
  it('takes the type a phone sends, and a draft from before there were types', async () => {
    const sent = { key: 'pin-new-1', kind: 'Property', address: '5 Elm St' };
    locations = [];
    expect(await file({ newLocation: { ...sent, type: 'City-owned property' } })).toMatchObject({ kind: 'City Owned Property' });
    locations = [];
    expect(await file({ newLocation: sent })).toMatchObject({ kind: 'Private Property' });
    locations = [];
    expect(await file({ newLocation: { ...sent, kind: 'Street spot' } })).toMatchObject({ kind: 'Street/Sidewalk' });
  });
  it('still saves the location when the database no longer has the name for a tree well', async () => {
    const quiet = spyOn(console, 'error').mockImplementation(() => {});
    locations = [];
    refused = ['Treewell'];
    expect(await file({ location: 'Mission St', treatmentPoint: 'Burrow' })).toMatchObject({ kind: 'Street/Sidewalk' });
    expect(locations).toHaveLength(1);
    locations = [];
    refused = ['Treewell', 'Street/Sidewalk'];
    await expect(file({ location: 'Mission St', treatmentPoint: 'Burrow' })).rejects.toThrow('Invalid option');
    quiet.mockRestore();
  });
  it('does not make a location from coordinates alone', async () => {
    locations = [];
    expect(await file({ location: 'GPS 37.79000, -122.39000' })).toBeNull();
    expect(await file({ latitude: undefined, longitude: undefined })).toBeNull();
    expect(locations).toHaveLength(0);
  });
  it('does not make one when a phone asks for a location named by its coordinates', async () => {
    const bare = { ...pin, location: 'GPS 37.79000, -122.39000' };
    const newLocation = { key: pin.submissionKey, kind: 'Street spot', address: bare.location, latitude: pin.latitude, longitude: pin.longitude };
    locations = [];
    expect(await file({ location: bare.location, newLocation })).toBeNull();
    expect(locations).toHaveLength(0);
    // The address was looked up after all, so the pin files itself by it.
    expect(await file({ newLocation })).toMatchObject({ address: '100 Main St' });
  });
  it('is matched when its complaint is somewhere else', async () => {
    locations.push({ id: 'far', kind: 'Property', address: '9 Pier Rd', latitude: 37.75, longitude: -122.39 });
    expect((await file({}, { id: 'c1', locationRecord: ['far'] }))?.id).toBe('loc1');
    expect((await file({ location: '5 Elm St' }, { id: 'c1', locationRecord: ['loc1'] }))?.id).toBe('loc1');
  });
  it('is not filed under the complaint’s property when it is a drain or vault', async () => {
    const complaint = { id: 'c1', address: '100 Main St', locationRecord: ['loc1'] };
    for (const treatmentPoint of ['Catch basin', 'Sewer manhole']) expect(await file({ treatmentPoint }, complaint)).toBeNull();
    expect((await file({ treatmentPoint: 'Burrow' }, complaint))?.id).toBe('loc1');
    // Someone at the spot chose it, so it stands.
    expect((await file({ treatmentPoint: 'Catch basin', locationRecordId: 'loc1' }, complaint))?.id).toBe('loc1');
  });
  it('leaves "no activity" records alone, and still saves when the list fails', async () => {
    expect(await file({ noActivityObserved: true })).toBeNull();
    listFails = true;
    expect(await file()).toBeNull();
  });
});
