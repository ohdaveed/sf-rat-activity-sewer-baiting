import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activityRow, gpsText, sfTimeOn, wasBackdated } from './activity-row';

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

  it('leaves the time out when the sighting was entered on a later day', () => {
    // Seen on the 20th, typed in on the 22nd: 10:10 AM is when it was typed.
    assert.equal(activityRow({ ...base, dateObserved: '2026-12-20' }).time, '');
    assert.match(sfTimeOn('2026-12-22', base.loggedAt), /^10:10\sAM$/);
    // 11:30 PM on the 21st in San Francisco is already the 22nd in UTC.
    assert.match(sfTimeOn('2026-12-21', '2026-12-22T07:30:00.000Z'), /^11:30\sPM$/);
    assert.equal(sfTimeOn('2026-12-22', '2026-12-22T07:30:00.000Z'), '');
    assert.equal(sfTimeOn('2026-12-22', ''), '');
    // Records from before the date was saved show their time.
    assert.match(sfTimeOn('', base.loggedAt), /^10:10\sAM$/);
  });

  it('calls a pin backdated when it was seen on an earlier San Francisco day than it was logged', () => {
    assert.equal(wasBackdated({ dateObserved: '2026-12-20', loggedAt: base.loggedAt }), true);
    assert.equal(wasBackdated({ dateObserved: '2026-12-22', loggedAt: base.loggedAt }), false);
    // 11:30 PM on the 21st in San Francisco is already the 22nd in UTC.
    assert.equal(wasBackdated({ dateObserved: '2026-12-21', loggedAt: '2026-12-22T07:30:00.000Z' }), false);
    // A mosquito report can be backdated to an earlier time on the same day.
    assert.equal(wasBackdated({ dateObserved: '2026-12-22', loggedAt: base.loggedAt, reportType: 'Backdated report' }), true);
    assert.equal(wasBackdated({ dateObserved: '2026-12-22', loggedAt: base.loggedAt, reportType: 'Field visit' }), false);
    // Nothing to compare: not marked.
    assert.equal(wasBackdated({ dateObserved: '', loggedAt: base.loggedAt }), false);
    assert.equal(wasBackdated({ dateObserved: '2026-12-20', loggedAt: '' }), false);
  });

  it('works for a pin with nothing else recorded', () => {
    const row = activityRow({ ...base, loggedAt: '', pests: [], signs: [], signLevels: {}, activityLevel: '', latitude: null, crossStreet: '', zipCode: '' });
    assert.deepEqual([row.time, row.activity, row.severity, gpsText(row), row.address], ['', 'Rodent activity', '', '', '100 Valencia St']);
  });
});
