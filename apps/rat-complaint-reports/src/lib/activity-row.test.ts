import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activityRow, gpsText } from './activity-row';

const base = {
  dateObserved: '2026-12-22T00:00:00.000Z', loggedAt: '2026-12-22T18:10:00.000Z', pests: ['Rats'], signs: ['Burrows', 'Droppings'], signLevels: { Burrows: 'High' as const },
  activityLevel: 'High', latitude: 37.7612, longitude: -122.4201, location: '100 Valencia St', crossStreet: '16th St', zipCode: '94103', exactSpot: 'NW corner',
};

describe('activityRow', () => {
  it('shows the date, San Francisco time, activity, severity, GPS and address', () => {
    const row = activityRow(base);
    assert.equal(row.date, '2026-12-22');
    assert.match(row.time, /^10:10\sAM$/);
    assert.equal(row.activity, 'Rats, Burrows (High), Droppings');
    assert.equal(row.severity, 'High');
    assert.equal(gpsText(row), '37.76120, -122.42010');
    assert.equal(row.address, '100 Valencia St, near 16th St, 94103');
  });

  it('works for a pin with nothing else recorded', () => {
    const row = activityRow({ ...base, loggedAt: '', pests: [], signs: [], signLevels: {}, activityLevel: '', latitude: null, crossStreet: '', zipCode: '' });
    assert.deepEqual([row.time, row.activity, row.severity, gpsText(row), row.address], ['', 'Rodent activity', '', '', '100 Valencia St']);
  });
});
