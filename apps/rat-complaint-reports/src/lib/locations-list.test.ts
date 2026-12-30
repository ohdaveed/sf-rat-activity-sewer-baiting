import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LocationListItem } from './locations';
import { demoWord, filterCounts, filterLocations, locationIds, rowSummary, searchLocations, showingText } from './locations-list';

const row = (id: string, over: Partial<LocationListItem> = {}): LocationListItem => ({
  id, locationId: `L-10${id}`, legacyId: '', kind: 'Property', type: 'Private property', address: `${id} Main St`, crossStreet: '', zipCode: '94105', blockLot: '', latitude: 37.79, longitude: -122.39,
  complaints: 0, openComplaints: 0, inspections: 0, requests: 0, unsent: 0, lastInspected: '', ...over,
});

const list = [
  row('01', { locationId: '123951', address: '884 47th Ave', blockLot: '1689/029', complaints: 1, openComplaints: 1 }),
  row('02', { type: 'City-owned property', address: '1870 Washington Street', complaints: 2 }),
  row('11', { kind: 'Street spot', type: 'Tree well', address: 'TEST 1 catch basin, please ignore', inspections: 2 }),
  row('22', { kind: 'Street spot', type: 'Street/Sidewalk', address: 'DEMO 5 - Haight St and Fillmore St', inspections: 2, requests: 1, unsent: 1 }),
  row('24', { address: '634 Edna Street', inspections: 2, requests: 1, unsent: 2 }),
];
const ids = (rows: readonly LocationListItem[]) => rows.map(item => item.id);

describe('locationIds', () => {
  it('tells an ID the app made from a number printed on an older complaint', () => {
    assert.deepEqual(locationIds({ locationId: ' l-1022 ' }), { appId: 'L-1022', legacyId: '' });
    assert.deepEqual(locationIds({ locationId: '123951' }), { appId: '', legacyId: '123951' });
    assert.deepEqual(locationIds({ locationId: '' }), { appId: '', legacyId: '' });
  });
  it('gives both numbers once the older one is kept as the legacy ID', () => {
    assert.deepEqual(locationIds({ locationId: 'L-1001', legacyId: ' 123951 ' }), { appId: 'L-1001', legacyId: '123951' });
    assert.deepEqual(locationIds({ locationId: 'L-1001', legacyId: null }), { appId: 'L-1001', legacyId: '' });
  });
});

describe('demoWord', () => {
  it('names demo and test locations by how their name starts', () => {
    assert.equal(demoWord({ address: 'DEMO 5 - Haight St and Fillmore St' }), 'Demo');
    assert.equal(demoWord({ address: 'TEST 1 catch basin, please ignore' }), 'Test');
    assert.equal(demoWord({ address: 'TEST DEMO 3 - Ocean Ave' }), 'Test');
    assert.equal(demoWord({ address: 'demo 9' }), 'Demo');
  });
  it('leaves real addresses alone, even ones that hold the word', () => {
    assert.equal(demoWord({ address: '167 Noe Street' }), null);
    assert.equal(demoWord({ address: '12 Testa Way' }), null);
    assert.equal(demoWord({ address: '40 Demonstration Garden Path' }), null);
  });
});

describe('rowSummary', () => {
  it('counts complaints, visits and baiting requests, in that order', () => {
    assert.equal(rowSummary({ complaints: 1, inspections: 2, requests: 1 }, 'Dec 23, 2026'), '1 complaint · 2 visits · 1 request · last visited Dec 23, 2026');
  });
  it('leaves out what has not happened', () => {
    assert.equal(rowSummary({ complaints: 0, inspections: 1, requests: 0 }, 'Dec 23, 2026'), '1 visit · last visited Dec 23, 2026');
  });
  it('says so when nothing has happened', () => {
    assert.equal(rowSummary({ complaints: 0, inspections: 0, requests: 0 }), 'No complaints, visits or requests yet');
  });
});

describe('searchLocations', () => {
  it('finds a location by either kind of ID, by address and by block and lot', () => {
    assert.deepEqual(ids(searchLocations(list, { search: '123951' })), ['01']);
    const moved = [row('01', { locationId: 'L-1001', legacyId: '123951' }), row('02')];
    assert.deepEqual(ids(searchLocations(moved, { search: '123951' })), ['01']);
    assert.deepEqual(ids(searchLocations(moved, { search: 'l-1001' })), ['01']);
    assert.deepEqual(ids(searchLocations(list, { search: 'l-1024' })), ['24']);
    assert.deepEqual(ids(searchLocations(list, { search: 'washington 1870' })), ['02']);
    assert.deepEqual(ids(searchLocations(list, { search: '1689/029' })), ['01']);
  });
  it('hides demo and test locations only when asked', () => {
    assert.equal(searchLocations(list, { search: '' }).length, 5);
    assert.deepEqual(ids(searchLocations(list, { search: '', hideDemo: true })), ['01', '02', '24']);
    assert.deepEqual(ids(searchLocations(list, { search: 'haight', hideDemo: true })), []);
  });
});

describe('filterLocations', () => {
  it('keeps one type of location', () => {
    assert.deepEqual(ids(filterLocations(list, { search: '', kind: 'property' })), ['01', '24']);
    assert.deepEqual(ids(filterLocations(list, { search: '', kind: 'street' })), ['22']);
    assert.deepEqual(ids(filterLocations(list, { search: '', kind: 'city' })), ['02']);
    assert.deepEqual(ids(filterLocations(list, { search: '', kind: 'treewell' })), ['11']);
  });
  it('keeps locations with activity to review or with an open complaint', () => {
    assert.deepEqual(ids(filterLocations(list, { search: '', toReview: true })), ['22', '24']);
    assert.deepEqual(ids(filterLocations(list, { search: '', openComplaints: true })), ['01']);
  });
  it('needs every filter that is on to match', () => {
    assert.deepEqual(ids(filterLocations(list, { search: '', kind: 'street', toReview: true })), ['22']);
    assert.deepEqual(ids(filterLocations(list, { search: '', kind: 'street', toReview: true, hideDemo: true })), []);
    assert.deepEqual(ids(filterLocations(list, { search: 'edna', kind: 'property', toReview: true })), ['24']);
    assert.deepEqual(ids(filterLocations(list, { search: '', toReview: true, openComplaints: true })), []);
  });
  it('keeps the order it was given', () => {
    assert.deepEqual(ids(filterLocations([...list].reverse(), { search: '' })), ['24', '22', '11', '02', '01']);
  });
});

describe('filterCounts', () => {
  it('counts what each button would show', () => {
    assert.deepEqual(filterCounts(list), { all: 5, property: 2, city: 1, street: 1, treewell: 1, toReview: 2, openComplaints: 1 });
    assert.deepEqual(filterCounts(searchLocations(list, { search: '', hideDemo: true })), { all: 3, property: 2, city: 1, street: 0, treewell: 0, toReview: 1, openComplaints: 1 });
    assert.deepEqual(filterCounts([]), { all: 0, property: 0, city: 0, street: 0, treewell: 0, toReview: 0, openComplaints: 0 });
  });
});

describe('showingText', () => {
  it('says how many locations are listed', () => {
    assert.equal(showingText(15, 15), 'Showing 15 locations');
    assert.equal(showingText(1, 1), 'Showing 1 location');
    assert.equal(showingText(0, 0), 'Showing 0 locations');
  });
  it('says how many more wait behind Show more', () => {
    assert.equal(showingText(100, 240), 'Showing 100 of 240 locations');
  });
});
