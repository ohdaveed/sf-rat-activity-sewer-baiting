import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activityState, groupSpots, isRodentActivity, mergeSpots, splitByLocation, type ReviewSpot } from './activity-groups';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';

const FOOT = 1 / 364_567; // degrees of latitude per foot, close enough at this scale
const spot = (id: string, feetNorth: number, extra: Partial<ReviewSpot> = {}): ReviewSpot => ({
  id, groupKey: 'g1', loggedAt: '2026-12-22T18:00:00.000Z', dateObserved: '2026-12-22', location: `${id} St`, crossStreet: '', zipCode: '94110',
  latitude: 37.76 + feetNorth * FOOT, longitude: -122.42, signs: [], signLevels: {}, activityLevel: '', pests: [], otherActivity: '',
  foodAndGarbageSources: '', harborageSitesObserved: '', treeWellsWithActivity: null, catchBasinsWithActivity: null, details: '', photos: [],
  technicianName: 'Tech', complaintIds: [], complaintNumbers: [], state: 'unsent', requestId: '', requestNumber: '', ...extra,
});

describe('activityState', () => {
  it('counts only requests that really went to Pestec as sent', () => {
    assert.equal(activityState({ sentRequests: 0, openRequestId: '' }), 'unsent');
    assert.equal(activityState({ sentRequests: 0, openRequestId: 'r1' }), 'in_request');
    assert.equal(activityState({ sentRequests: 1, openRequestId: 'r2' }), 'sent');
  });
});

describe('isRodentActivity', () => {
  it('accepts a pin on its own and refuses "no activity found"', () => {
    assert.equal(isRodentActivity({ noActivityObserved: false, groupKey: 'g', signs: [], pests: [] }), true);
    assert.equal(isRodentActivity({ noActivityObserved: true, groupKey: 'g', signs: ['Burrows'], pests: [] }), false);
  });
  it('needs a sign or pest on records saved before groups existed', () => {
    assert.equal(isRodentActivity({ noActivityObserved: false, groupKey: '', signs: [], pests: [] }), false);
    assert.equal(isRodentActivity({ noActivityObserved: false, groupKey: '', signs: ['Burrows'], pests: [] }), true);
  });
});

describe('groupSpots', () => {
  it('groups pins sent together, newest first, with the highest level', () => {
    const groups = groupSpots([
      spot('a', 0, { groupKey: 'old', loggedAt: '2026-12-20T18:00:00.000Z', activityLevel: 'Low' }),
      spot('b', 0, { groupKey: 'new', loggedAt: '2026-12-21T18:00:00.000Z', activityLevel: 'Low' }),
      spot('c', 0, { groupKey: 'new', loggedAt: '2026-12-21T18:00:00.000Z', activityLevel: 'High' }),
    ]);
    assert.deepEqual(groups.map(group => [group.key, group.spots.length, group.level]), [['new', 2, 'High'], ['old', 1, 'Low']]);
  });
  it('keeps older records without a group separate', () => {
    assert.equal(groupSpots([spot('a', 0, { groupKey: '' }), spot('b', 0, { groupKey: '' })]).length, 2);
  });
});

describe('splitByLocation', () => {
  it('combines within 500 feet and separates beyond it', () => {
    const splits = splitByLocation(['a', 'b', 'c'], [spot('a', 0), spot('b', 490), spot('c', 5000)]);
    assert.deepEqual(splits.map(split => [...split.spotIds].sort()), [['a', 'b'], ['c']]);
    assert.equal(splitByLocation(['a', 'b'], [spot('a', 0), spot('b', 515)]).length, 2);
  });
  it('offers unticked activity nearby, once', () => {
    const splits = splitByLocation(['a', 'c'], [spot('a', 0), spot('b', 400), spot('c', 800), spot('d', 9000)]);
    assert.deepEqual(splits.flatMap(split => split.nearbyIds), ['b']);
    assert.equal(splits.length, 2);
  });
  it('puts every ticked pin in exactly one request, along a long street', () => {
    const line = Array.from({ length: 12 }, (_, index) => spot(`s${index}`, index * 300));
    const ids = splitByLocation(line.map(item => item.id), line).flatMap(split => split.spotIds);
    assert.deepEqual([...ids].sort(), line.map(item => item.id).sort());
  });
  it('centers on the tapped pin when one is given', () => {
    const [first] = splitByLocation(['a'], [spot('a', 0), spot('b', 400), spot('c', 800)], 'a');
    assert.deepEqual(first, { anchorId: 'a', spotIds: ['a'], nearbyIds: ['b'] });
  });
  it('never merges pins without coordinates', () => {
    const lost = { latitude: null, longitude: null };
    assert.equal(splitByLocation(['a', 'b'], [spot('a', 0, lost), spot('b', 0, lost)]).length, 2);
  });
});

describe('mergeSpots', () => {
  it('keeps the highest level per sign, sums counts and leaves notes out', () => {
    const merged = mergeSpots([
      spot('a', 0, { signs: ['Burrows'], signLevels: { Burrows: 'Low' }, activityLevel: 'Low', treeWellsWithActivity: 2, foodAndGarbageSources: 'Open bins', details: 'Ask Jane at unit 4', complaintIds: ['c1'] }),
      spot('b', 10, { signs: ['Burrows', 'Droppings'], signLevels: { Burrows: 'High', Droppings: 'Low' }, activityLevel: 'High', treeWellsWithActivity: 1, foodAndGarbageSources: 'Open bins', complaintIds: ['c1', 'c2'], dateObserved: '2026-12-23' }),
    ]);
    assert.deepEqual(merged.signLevels, { Burrows: 'High', Droppings: 'Low' });
    assert.equal(merged.activityLevel, 'High');
    assert.equal(merged.treeWellsWithActivity, 3);
    assert.equal(merged.catchBasinsWithActivity, null);
    assert.equal(merged.foodAndGarbageSources, 'Open bins');
    assert.equal(merged.dateObserved, '2026-12-23');
    assert.deepEqual(merged.complaintIds, ['c1', 'c2']);
    assert.ok(!JSON.stringify(merged).includes('Jane'));
  });
  it('carries the mosquito flag', () => {
    const merged = mergeSpots([spot('a', 0), spot('b', 0, { otherActivity: MOSQUITO_LARVAE_CATCH_BASIN_TAG })]);
    assert.equal(merged.otherActivity, MOSQUITO_LARVAE_CATCH_BASIN_TAG);
    assert.deepEqual(merged.pests, ['Other pest']);
  });
});
