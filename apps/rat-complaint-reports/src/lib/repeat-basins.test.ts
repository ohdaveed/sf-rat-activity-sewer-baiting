import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cornersOf, findRepeatBasins, repeatCounts, repeatLines, type BasinSighting, REPEAT_COLUMNS } from './repeat-basins';

const TODAY = '2026-12-23';
const seen = (activityId: string, dateObserved: string, extra: Partial<BasinSighting> = {}): BasinSighting => ({
  activityId, dateObserved, backdated: false, recordId: '', locationRecordId: '', noticeNumber: `TF-${activityId}`, status: 'Waiting', location: '100 Test St', crossStreet: '', zipCode: '94103', exactSpot: 'NW corner',
  latitude: 37.76, longitude: -122.42, lifeStages: ['Larvae'], level: 'High', pesticide: '', sentDay: '', stillFailure: true, correctedAfterSending: false, ...extra,
});
const NEAR = 37.7602; // about 73 feet north
const FAR = 37.7604; // about 145 feet north

describe('repeat catch basins', () => {
  it('needs the same corner, close by, on two different days', () => {
    const [repeat, ...rest] = findRepeatBasins([seen('a', '2026-11-01'), seen('b', '2026-12-20', { latitude: NEAR, location: '104 Test St' })], TODAY);
    assert.deepEqual([repeat.confirmed, repeat.place, repeat.times, repeat.days, rest.length], [true, 'NW corner', 2, ['2026-11-01', '2026-12-20'], 0]);
    assert.equal(repeat.sightings[0].activityId, 'b');
    assert.equal(findRepeatBasins([seen('a', '2026-12-20'), seen('b', '2026-12-20')], TODAY).length, 0);
    assert.equal(findRepeatBasins([seen('a', '2026-11-01'), seen('b', '2026-12-20', { exactSpot: 'SE corner' })], TODAY).length, 0);
    assert.equal(findRepeatBasins([seen('a', '2026-11-01'), seen('b', '2026-12-20', { latitude: FAR })], TODAY).length, 0);
  });
  it('leaves out what is not a failure, or is over 12 months old', () => {
    assert.equal(findRepeatBasins([seen('a', '2026-11-01', { status: 'Not a failure' }), seen('b', '2026-12-20')], TODAY).length, 0);
    assert.equal(findRepeatBasins([seen('a', '2025-12-23'), seen('b', '2026-12-20')], TODAY).length, 0);
    assert.equal(findRepeatBasins([seen('a', '2025-12-24'), seen('b', '2026-12-20', { status: 'Resolved' })], TODAY).length, 1);
  });
  it('lists corners with the same reports together, and one that failed more often by itself, first', () => {
    const both = 'NW corner, NE corner';
    assert.deepEqual(findRepeatBasins([seen('a', '2026-11-01', { exactSpot: both }), seen('b', '2026-12-01', { exactSpot: both })], TODAY).map(item => item.place), [both]);
    const uneven = findRepeatBasins([seen('a', '2026-11-01', { exactSpot: both }), seen('b', '2026-12-01', { exactSpot: both }), seen('c', '2026-12-20', { exactSpot: 'NE corner, by the hydrant' })], TODAY);
    assert.deepEqual(uneven.map(item => [item.place, item.times]), [['NE corner', 3], ['NW corner', 2]]);
    assert.equal(repeatCounts(uneven).get('a'), 3);
  });
  it('asks a person to check when a corner is missing', () => {
    const found = findRepeatBasins([seen('a', '2026-11-01'), seen('b', '2026-12-20', { exactSpot: 'By the bus stop' })], TODAY);
    assert.deepEqual(found.map(item => [item.confirmed, item.times]), [[false, 2]]);
    assert.equal(repeatCounts(found).size, 0);
    assert.deepEqual(repeatLines(found, 'a'), []);
  });
  it('reads a corner with more words after it, but not when they could mean another corner', () => {
    assert.deepEqual(cornersOf('NW corner by bus stop'), ['NW corner']);
    assert.deepEqual(cornersOf('nw corner of 5th St, SE corner near the tree'), ['NW corner', 'SE corner']);
    for (const unsure of ['NW corner or NE corner', 'NW corner?', 'NW corner across from the bus stop', 'NW corner and SW', 'By the NW corner', 'NW cornerstone'])
      assert.deepEqual(cornersOf(unsure), [], unsure);
    const [repeat] = findRepeatBasins([seen('a', '2026-11-01', { exactSpot: 'NW corner by bus stop' }), seen('b', '2026-12-20')], TODAY);
    assert.deepEqual([repeat.confirmed, repeat.place], [true, 'NW corner']);
  });
  it('without a pin, needs the same address, and a person to check', () => {
    const noPin = { latitude: null, longitude: null };
    const street = { ...noPin, location: 'Mission St' };
    for (const pair of [[seen('a', '2026-11-01', noPin), seen('b', '2026-12-20')], [seen('a', '2026-11-01', street), seen('b', '2026-12-20', street)]]) {
      const found = findRepeatBasins(pair, TODAY);
      assert.deepEqual(found.map(item => [item.confirmed, item.times]), [[false, 2]]);
      assert.deepEqual(repeatLines(found, 'b'), []);
    }
    assert.equal(findRepeatBasins([seen('a', '2026-11-01', street), seen('b', '2026-12-20', { ...street, exactSpot: 'SE corner' })], TODAY).length, 0);
    assert.equal(findRepeatBasins([seen('a', '2026-11-01', { ...noPin, location: '900 Other St' }), seen('b', '2026-12-20')], TODAY).length, 0);
  });
  it('writes the line Pestec sees', () => {
    const [line] = repeatLines(findRepeatBasins([seen('a', '2026-11-01'), seen('b', '2026-12-20')], TODAY), 'b');
    assert.equal(line, `NW corner: found 2 times in 12 months (Nov 1, 2026; Dec 20, 2026)`);
    assert.deepEqual(cornersOf('nw corner, by the hydrant'), ['NW corner']);
  });
  it('gives each notice a date and status in the download, not its internal number', () => {
    const [basin] = findRepeatBasins([seen('a', '2026-11-01', { status: 'Sent' }), seen('b', '2026-12-20')], TODAY);
    const row = REPEAT_COLUMNS.map(column => String(column.csv(basin!)));
    assert.ok(!row.join().includes('TF-'));
    assert.deepEqual(row[REPEAT_COLUMNS.findIndex(column => column.header === 'Pestec notices')]!.split('; ').sort(), ['2026-11-01: Sent', '2026-12-20: Waiting']);
  });
  it('leaves out a report corrected so it is no longer a failure', () => {
    const pair = [seen('a', '2026-11-01'), seen('b', '2026-12-01', { status: 'Sent', stillFailure: false, correctedAfterSending: true })];
    assert.equal(findRepeatBasins(pair, TODAY).length, 0);
  });
});
