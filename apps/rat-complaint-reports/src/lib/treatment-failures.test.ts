import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, calendarDay, noticeMessage, noticeNumberFor, noticeRows, repeatBanner, sortFailures, type TreatmentFailure } from './treatment-failures';

const failure: TreatmentFailure = {
  activityId: '11111111-2222-3333-4444-5555abcdef01', recordId: '', noticeNumber: 'TF-261222-CDEF01', status: 'Waiting', location: '100 Test St', crossStreet: 'Mission St', zipCode: '94103', exactSpot: 'NW corner',
  latitude: 37.76, longitude: -122.42, dateObserved: '2026-12-22', lifeStages: ['Larvae', 'Pupae'], level: 'High', pesticide: 'FourStar Briquet, 1 briquet', photos: [{ url: 'https://example.com/a.jpg', filename: 'a.jpg' }], photoSkipped: false,
  technicianName: 'Test Technician', sentDay: '', resolutionNote: 'Staff only note', stillFailure: true, correctedAfterSending: false,
};

describe('treatment failures', () => {
  it('gives the same activity the same notice number', () => {
    assert.equal(noticeNumberFor(failure.activityId, failure.dateObserved), 'TF-261222-CDEF01');
  });
  it('reads a date field as the day it was saved', () => {
    assert.equal(calendarDay('2026-12-29 00:00:00+00'), '2026-12-29');
    assert.equal(calendarDay(null), '');
  });
  it('adds days across a year end', () => {
    assert.equal(addDays('2026-12-29', 7), '2027-01-05');
  });
  it('is an FYI: no request to treat again, no due date', () => {
    const { subject, heading, summary, note } = noticeMessage(failure);
    assert.equal(subject, 'Mosquito activity reported at 100 Test St');
    assert.equal(heading, 'Mosquito Activity Detected in Catch Basin at 100 Test St, Northwest corner');
    // The notice number is for our records. It means nothing to a reader.
    assert.ok(!JSON.stringify([noticeMessage(failure), noticeRows(failure)]).includes('TF-'));
    const said = [subject, heading, summary, note, ...noticeRows(failure).flat()].join('|');
    assert.ok(said.includes('for your records, and no reply is needed'));
    assert.ok(said.includes('in a catch basin at the northwest corner near 100 Test St on Dec 22, 2026. This catch basin is on your monthly treatment route.'));
    assert.ok(noticeMessage({ ...failure, exactSpot: '', dateObserved: '', lifeStages: ['Pupae'] }).summary.startsWith('Our staff found live mosquito pupae in a catch basin near 100 Test St. This'));
    assert.ok(noticeMessage({ ...failure, exactSpot: 'NW corner, NE corner' }).summary.includes('These catch basins are on'));
    assert.doesNotMatch(said, /re-?treat|please|again|due|failure/i);
  });
  it('tells Pestec the place and finding, never a name or a staff note', () => {
    const rows = noticeRows(failure);
    const said = rows.flat().join('|');
    for (const part of ['Mosquito larvae and pupae in catch basin water', 'High', 'FourStar Briquet, 1 briquet', '1 attached', 'Dec 22, 2026']) assert.ok(said.includes(part), part);
    assert.ok(!said.includes('Technician') && !said.includes('Staff only'));
  });
  it('tells Pestec when a catch basin is a repeat', () => {
    assert.deepEqual(repeatBanner([]), []);
    assert.deepEqual(repeatBanner(['NW corner: found 2 times']), ['Repeat catch basin — Northwest corner: found 2 times']);
  });
  it('puts the oldest waiting and the oldest sent first', () => {
    const make = (activityId: string, extra: Partial<TreatmentFailure>) => ({ ...failure, activityId, ...extra });
    const sorted = sortFailures([make('a', {}), make('b', { dateObserved: '2026-12-01' }), make('c', { status: 'Sent', sentDay: '2026-12-30' }), make('d', { status: 'Sent', sentDay: '2026-12-25' }), make('e', { status: 'Not a failure' })]);
    assert.deepEqual([sorted.waiting, sorted.sent, sorted.settled].map(list => list.map(item => item.activityId)), [['b', 'a'], ['d', 'c'], ['e']]);
  });
});
