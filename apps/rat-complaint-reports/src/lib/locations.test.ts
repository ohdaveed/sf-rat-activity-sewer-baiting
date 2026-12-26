import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addressKey, appLocationId, batchProblem, duplicateLocationIds, groupByDate, inspectionKey, isAppLocationId, isRequestOpen, kindForPin, likelyLocation,
  kindFromStored, kindLabel, kindNoun, legacyIdOf, LOCATION_KINDS, locationPestecState, matchComplaint, nearbyLocations, offersNewLocation, sameAddress, storedKind, tidyAddress, TREATMENT_POINTS, treatmentPointLabel, treatmentPointText, visitsByDay, type LocationSummary,
} from './locations';

const place = (id: string, over: Partial<LocationSummary> = {}): LocationSummary => ({
  id, locationId: id.toUpperCase(), legacyId: '', kind: 'Property', address: '100 Main St', crossStreet: '', zipCode: '94105', blockLot: '', latitude: 37.79, longitude: -122.39, ...over,
});

describe('location IDs', () => {
  it('starts app IDs with a letter so they never match a PDF number', () => {
    assert.equal(appLocationId(1), 'L-1001');
    assert.equal(isAppLocationId(' l-1001 '), true);
    assert.equal(isAppLocationId('123951'), false);
  });
});

describe('addresses', () => {
  it('ignores units, city, case and suffix spelling', () => {
    assert.equal(addressKey('0100 Main Street, San Francisco, CA'), addressKey('100 MAIN ST'));
    assert.equal(sameAddress('100 Main St Apt 4', '100 main street #7'), true);
    assert.equal(sameAddress('100 Main St', '102 Main St'), false);
    assert.equal(sameAddress('', ''), false);
  });
});

describe('tidyAddress', () => {
  it('turns an address printed in capitals into ordinary case', () => {
    assert.equal(tidyAddress('884 47TH AVE'), '884 47th Ave');
    assert.equal(tidyAddress('  1870   WASHINGTON STREET '), '1870 Washington Street');
    assert.equal(tidyAddress('100 03RD ST, SAN FRANCISCO, CA 94107'), '100 03rd St, San Francisco, CA 94107');
  });
  it('keeps the capitals inside street names', () => {
    assert.equal(tidyAddress('1150 MCALLISTER ST'), '1150 McAllister St');
    assert.equal(tidyAddress("700 O'FARRELL ST"), "700 O'Farrell St");
    assert.equal(tidyAddress('1 MACARTHUR AVE'), '1 MacArthur Ave');
    assert.equal(tidyAddress('20 MACONDRAY LN'), '20 Macondray Ln');
  });
  it('keeps units, compass points and labels as they are', () => {
    assert.equal(tidyAddress('55 MAIN ST APT 3B'), '55 Main St Apt 3B');
    assert.equal(tidyAddress('1200 S VAN NESS AVE'), '1200 S Van Ness Ave');
    assert.equal(tidyAddress('DEMO 5 - HAIGHT ST AND FILLMORE ST'), 'DEMO 5 - Haight St and Fillmore St');
    assert.equal(tidyAddress('GPS 37.76000, -122.42000'), 'GPS 37.76000, -122.42000');
  });
  it('leaves an address someone typed in mixed case alone', () => {
    assert.equal(tidyAddress('1150 McAllister St'), '1150 McAllister St');
    assert.equal(tidyAddress('TEST 1 catch basin, please ignore'), 'TEST 1 catch basin, please ignore');
    assert.equal(tidyAddress('167 Noe Street'), '167 Noe Street');
    assert.equal(tidyAddress(''), '');
  });
  it('still compares equal to the address it came from', () => {
    assert.equal(sameAddress(tidyAddress('884 47TH AVE'), '884 47TH AVE'), true);
  });
});

describe('matchComplaint', () => {
  const known = [place('a', { locationId: '123951', blockLot: '0123/045' }), place('b', { address: '200 Oak St', blockLot: '0200-010' })];
  it('links the same ID at the same address', () => {
    assert.deepEqual(matchComplaint({ locationId: '123951', address: '100 Main Street', blockLot: '' }, known), { type: 'link', id: 'a' });
  });
  it('asks when the same ID has a different address', () => {
    assert.deepEqual(matchComplaint({ locationId: '123951', address: '9 Elm St', blockLot: '' }, known), { type: 'ask', reason: 'different_address', ids: ['a'] });
  });
  it('suggests by block and lot, then by address, and never links those by itself', () => {
    assert.deepEqual(matchComplaint({ locationId: '', address: '9 Elm St', blockLot: '123045' }, known), { type: 'ask', reason: 'block_lot', ids: ['a'] });
    assert.deepEqual(matchComplaint({ locationId: '777', address: '200 Oak Street', blockLot: '' }, known), { type: 'ask', reason: 'address', ids: ['b'] });
  });
  it('links by the legacy ID once the location has an L- number', () => {
    const moved = [place('a', { locationId: 'L-1001', legacyId: '123951' })];
    assert.deepEqual(matchComplaint({ locationId: ' 123951 ', address: '100 Main Street', blockLot: '' }, moved), { type: 'link', id: 'a' });
    assert.deepEqual(matchComplaint({ locationId: '123951', address: '9 Elm St', blockLot: '' }, moved), { type: 'ask', reason: 'different_address', ids: ['a'] });
    assert.deepEqual(matchComplaint({ locationId: '555', address: '9 Elm St', blockLot: '' }, moved), { type: 'none' });
  });
  it('never suggests a street spot by address', () => {
    assert.deepEqual(matchComplaint({ locationId: '', address: '100 Main St', blockLot: '' }, [place('s', { kind: 'Street spot' })]), { type: 'none' });
  });
});

describe('offering a complaint a new location', () => {
  it('does when it has none, or its address is no longer its location’s', () => {
    assert.equal(offersNewLocation('100 Main St', null), true);
    assert.equal(offersNewLocation('5 Elm St', place('a')), true);
    assert.equal(offersNewLocation('100 MAIN STREET, APT 2', place('a')), false);
    assert.equal(offersNewLocation(' ', null), false);
  });
});

describe('choosing a location for a pin', () => {
  it('offers locations within 500 feet, nearest first', () => {
    const near = place('near', { latitude: 37.7902 });
    const far = place('far', { latitude: 37.7912 });
    const outside = place('outside', { latitude: 37.795 });
    const found = nearbyLocations({ latitude: 37.79, longitude: -122.39 }, [outside, far, near, place('nopin', { latitude: null })]);
    assert.deepEqual(found.map(item => item.id), ['near', 'far']);
  });
  it('prefers the complaint location, then a matching address, and otherwise leaves it to staff', () => {
    const point = { latitude: 37.79, longitude: -122.39, location: '100 Main St' };
    const found = nearbyLocations(point, [place('a', { address: '5 Other St' }), place('b', { latitude: 37.7903 })]);
    assert.equal(likelyLocation(point, found), 'b');
    assert.equal(likelyLocation(point, found, 'a'), 'a');
    assert.equal(likelyLocation({ ...point, location: '1 Nowhere St' }, found), null);
  });
  it('makes drains, manholes and corners street spots', () => {
    assert.equal(kindForPin({ location: '100 Main St', locationType: 'Residential', treatmentPoint: 'Burrow' }), 'Property');
    assert.equal(kindForPin({ location: '100 Main St', locationType: 'Residential', treatmentPoint: 'Catch basin' }), 'Street spot');
    assert.equal(kindForPin({ location: '24th St', locationType: 'Residential', treatmentPoint: '' }), 'Street spot');
  });
});

describe('treatment points', () => {
  it('shows Burrow as a tree well burrow and leaves the others alone', () => {
    assert.deepEqual(TREATMENT_POINTS.map(treatmentPointLabel), ['Tree well burrow', 'Catch basin', 'PG&E vault', 'None']);
    assert.deepEqual(TREATMENT_POINTS.map(treatmentPointText), ['tree well burrow', 'catch basin', 'PG&E vault', 'none']);
  });
});

describe('inspections', () => {
  it('splits one outing by location and by day', () => {
    assert.notEqual(inspectionKey('g', 'a', '2026-12-01'), inspectionKey('g', 'b', '2026-12-01'));
    assert.notEqual(inspectionKey('g', 'a', '2026-12-01'), inspectionKey('g', 'a', '2026-12-02'));
  });
  it('groups activity by date, newest first', () => {
    const groups = groupByDate([{ date: '2026-12-01', id: 1 }, { date: '2026-12-03', id: 2 }, { date: '2026-12-01', id: 3 }]);
    assert.deepEqual(groups.map(group => [group.date, group.rows.map(row => row.id)]), [['2026-12-03', [2]], ['2026-12-01', [1, 3]]]);
  });
});

describe('visits', () => {
  const sfDay = (at: string) => at.slice(0, 10);
  it('puts the newest day first, and drops a time that is from another day', () => {
    const visits = [
      // Entered on the 24th about the 20th: the time is when it was typed.
      { id: 'late', date: '2026-12-20', at: '2026-12-24T15:00' },
      { id: 'morning', date: '2026-12-22', at: '2026-12-22T09:00' },
      { id: 'afternoon', date: '2026-12-22', at: '2026-12-22T14:00' },
      { id: 'undated', date: '', at: '2026-12-23T08:00' },
    ];
    assert.deepEqual(visitsByDay(visits, sfDay).map(visit => [visit.id, visit.at]), [
      ['afternoon', '2026-12-22T14:00'], ['morning', '2026-12-22T09:00'], ['late', ''], ['undated', '2026-12-23T08:00'],
    ]);
  });
});

describe('batches', () => {
  const at = { latitude: 37.79, longitude: -122.39, address: '100 Main St' };
  it('needs new activity with something to treat, a pin and an address', () => {
    assert.equal(batchProblem(at, [{ treatmentPoint: 'Burrow' }], false), '');
    assert.match(batchProblem(at, [], false), /no new activity/);
    assert.match(batchProblem(at, [{ treatmentPoint: 'None' }, { treatmentPoint: '' }], false), /at least one/);
    assert.match(batchProblem({ ...at, latitude: null }, [{ treatmentPoint: 'Burrow' }], false), /no pin/);
    assert.match(batchProblem(at, [{ treatmentPoint: 'Burrow' }], true), /not sent/);
  });
  it('treats a request as open until Pestec treats it or it is closed', () => {
    assert.equal(isRequestOpen({ sentToPestecAt: '2026-12-01', pestecStatus: 'Awaiting Pestec' }), true);
    assert.equal(isRequestOpen({ sentToPestecAt: '2026-12-01', pestecStatus: 'Treated' }), false);
    assert.equal(isRequestOpen({ sentToPestecAt: '2026-12-01', pestecStatus: 'Could not treat' }), true);
    // Supervisors can close only what is still open, and a closed request stays done.
    assert.equal(isRequestOpen({ sentToPestecAt: '2026-12-01', pestecStatus: 'Responded' }), true);
    assert.equal(isRequestOpen({ sentToPestecAt: '2026-12-01', pestecStatus: 'Closed' }), false);
    assert.equal(isRequestOpen({ sentToPestecAt: '', pestecStatus: '' }), false);
  });
});

describe('duplicate Location IDs', () => {
  it('groups locations that share an ID, ignoring case, spaces and blanks', () => {
    const found = duplicateLocationIds([
      place('a', { locationId: 'L-1002' }), place('b', { locationId: ' l-1002 ' }), place('c', { locationId: '123951' }),
      place('d', { locationId: '' }), place('e', { locationId: '' }),
    ]);
    assert.deepEqual(found.map(group => [group.locationId, group.locations.map(location => location.id)]), [['L-1002', ['a', 'b']]]);
  });
  it('groups locations that share a legacy ID, whichever field holds it', () => {
    const found = duplicateLocationIds([
      place('a', { locationId: 'L-1001', legacyId: '123951' }), place('b', { locationId: '123951' }), place('c', { locationId: 'L-1003', legacyId: '777' }),
    ]);
    assert.deepEqual(found.map(group => [group.locationId, group.locations.map(location => location.id)]), [['123951', ['a', 'b']]]);
  });
});

describe('the words for a kind of location', () => {
  it('shows a street spot as Public street and leaves Property alone', () => {
    assert.deepEqual(LOCATION_KINDS.map(kindLabel), ['Property', 'Public street']);
    assert.deepEqual(LOCATION_KINDS.map(kindNoun), ['property', 'public street location']);
  });

  it('reads every name the database has used for a street location as the same kind', () => {
    for (const name of ['Street/Sidewalk', 'Street spot', 'Treewell ', 'Tree well', 'street / sidewalk']) assert.equal(kindFromStored(name), 'Street spot', name);
  });

  it('reads the property names, an empty kind and an unknown one as a Property', () => {
    for (const name of ['Property', 'Private Property', 'City Owned Propert', 'City Owned Property', 'Park', '', null, undefined]) assert.equal(kindFromStored(name), 'Property', String(name));
  });

  it('saves the usual option name when the table uses it or has nothing to go on', () => {
    assert.equal(storedKind('Street spot'), 'Street/Sidewalk');
    assert.equal(storedKind('Property'), 'Private Property');
    const inUse = [{ kind: 'Private Property', count: 10 }, { kind: 'Street/Sidewalk', count: 2 }, { kind: 'Treewell ', count: 9 }];
    assert.equal(storedKind('Street spot', inUse), 'Street/Sidewalk');
    assert.equal(storedKind('Property', inUse), 'Private Property');
  });

  it('follows a renamed option by saving the name the table\'s records use most', () => {
    const inUse = [{ kind: 'Private Lot', count: '10' }, { kind: 'City Owned Property', count: '3' }, { kind: 'Sidewalk or street', count: '20' }, { kind: null, count: '4' }];
    assert.equal(storedKind('Property', inUse), 'Private Lot');
    assert.equal(storedKind('Street spot', inUse), 'Sidewalk or street');
  });

  it('reads back what it saves as the same kind', () => {
    assert.deepEqual(LOCATION_KINDS.map(kind => kindFromStored(storedKind(kind))), [...LOCATION_KINDS]);
  });
});

describe('legacyIdOf', () => {
  it('reads the legacy ID, or an older Location ID the app did not make', () => {
    assert.equal(legacyIdOf({ locationId: 'L-1001', legacyId: ' 123951 ' }), '123951');
    assert.equal(legacyIdOf({ locationId: '123951' }), '123951');
    assert.equal(legacyIdOf({ locationId: 'L-1002', legacyId: null }), '');
    assert.equal(legacyIdOf({ locationId: '' }), '');
  });
});

describe('the Pestec word on a location page', () => {
  const now = new Date('2026-12-24T18:00:00Z');
  const request = (over = {}) => ({ status: 'Sent to Pestec', pestecStatus: 'Awaiting Pestec', sentAt: '2026-12-23T18:00:00Z', acknowledgedAt: '', visits: [], ...over });
  const old = '2026-12-01T18:00:00Z';

  it('says how a request is late', () => {
    assert.equal(locationPestecState(request({ sentAt: old, acknowledgedAt: old }), now), 'Overdue');
    assert.equal(locationPestecState(request({ sentAt: '2026-12-17T18:00:00Z' }), now), 'Not confirmed');
    assert.equal(locationPestecState(request({ sentAt: old }), now), 'Overdue');
  });
  it('never calls a closed request late', () => assert.equal(locationPestecState(request({ sentAt: old, pestecStatus: 'Closed' }), now), 'Closed'));
  it('otherwise keeps what Pestec said, or leaves the request its own status', () => {
    assert.equal(locationPestecState(request(), now), 'Awaiting Pestec');
    assert.equal(locationPestecState(request({ sentAt: old, visits: [{ dateResponded: '2026-12-05' }], pestecStatus: 'Responded' }), now), 'Responded');
    assert.equal(locationPestecState(request({ status: 'Not sent', pestecStatus: '', sentAt: '' }), now), null);
  });
});
