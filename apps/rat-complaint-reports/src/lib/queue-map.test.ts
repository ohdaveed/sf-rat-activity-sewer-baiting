import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { groupBySpot, milesBetween, milesLabel, nearestFirst, type QueueMapComplaint } from './queue-map';

const at = (id: string, latitude: number | null, longitude: number | null = latitude === null ? null : -122.42): QueueMapComplaint =>
  ({ id, complaintId: id, address: '', crossStreet: '', zipCode: '', status: 'Open', archived: false, dateReceived: '', latitude, longitude });

describe('queue map', () => {
  it('puts the nearest first and complaints without a pin last', () => {
    const rows = [at('none', null), at('far', 37.79), at('near', 37.761)];
    const sorted = nearestFirst(rows, { latitude: 37.76, longitude: -122.42 });
    assert.deepEqual(sorted.map(row => row.id), ['near', 'far', 'none']);
    assert.equal(sorted[2].miles, null);
    assert.deepEqual(nearestFirst(rows, null).map(row => row.id), ['none', 'far', 'near']);
  });
  it('measures distance', () => {
    const miles = milesBetween({ latitude: 37.7955, longitude: -122.3937 }, { latitude: 37.7694, longitude: -122.4862 });
    assert.ok(miles > 5.2 && miles < 5.5, String(miles));
    assert.deepEqual([0.04, 1.26, 12.4].map(milesLabel), ['Less than 0.1 mi', '1.3 mi', '12 mi']);
  });
  it('gives complaints at one spot a single pin', () => {
    const spots = groupBySpot([at('a', 37.76), at('b', 37.76), at('c', 37.77), at('d', null)]);
    assert.deepEqual(spots.map(spot => spot.items.map(item => item.id)), [['a', 'b'], ['c']]);
  });
});
