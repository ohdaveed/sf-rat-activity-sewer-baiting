import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, calendarDay, noticeMessage, noticeNumberFor, repeatBanner, sortFailures, type TreatmentFailure } from './treatment-failures';

const failure: TreatmentFailure = {
  activityId: '11111111-2222-3333-4444-5555abcdef01', recordId: '', locationRecordId: '', noticeNumber: 'TF-261222-CDEF01', status: 'Waiting', location: '100 Test St', crossStreet: 'Mission St', zipCode: '94103', exactSpot: 'NW corner',
  latitude: 37.76, longitude: -122.42, dateObserved: '2026-12-22', backdated: false, lifeStages: ['Larvae', 'Pupae'], level: 'High', pesticide: 'FourStar Briquet, 1 briquet', photos: [{ url: 'https://example.com/a.jpg', filename: 'a.jpg' }], photoSkipped: false,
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
    assert.equal(subject, 'Mosquito activity notice: 100 Test St, Northwest corner');
    assert.equal(heading, 'Mosquito activity notice: 100 Test St, Northwest corner');
    const said = [subject, heading, summary, note].join('|');
    assert.ok(said.includes('This is for your records. You don’t need to reply.'));
    assert.ok(said.includes('On Dec 22, 2026, our staff found live mosquito larvae and pupae in the catch basin below. It is on your monthly treatment route.'));
    assert.ok(noticeMessage({ ...failure, exactSpot: '', dateObserved: '', lifeStages: ['Pupae'] }).summary.startsWith('Our staff found live mosquito pupae in the catch basin below. It is on'));
    assert.ok(noticeMessage({ ...failure, exactSpot: 'NW corner, NE corner' }).summary.includes('in the catch basins below. They are on'));
    const several = noticeMessage({ ...failure, exactSpot: 'NW corner, NE corner' });
    assert.equal(several.subject, 'Mosquito activity notice: 100 Test St, Northwest corner, northeast corner');
    assert.equal(noticeMessage({ ...failure, location: '', exactSpot: '' }).heading, 'Mosquito activity notice');
    assert.doesNotMatch(said, /re-?treat|please|again|due|failure/i);
  });
  it('tells Pestec when a catch basin is a repeat', () => {
    assert.deepEqual(repeatBanner([]), []);
    assert.deepEqual(repeatBanner(['NW corner: found 2 times']), ['Repeat detection — Northwest corner catch basin: Live mosquitoes found 2 times.']);
  });
  it('puts the oldest waiting and the oldest sent first', () => {
    const make = (activityId: string, extra: Partial<TreatmentFailure>) => ({ ...failure, activityId, ...extra });
    const sorted = sortFailures([make('a', {}), make('b', { dateObserved: '2026-12-01' }), make('c', { status: 'Sent', sentDay: '2026-12-30' }), make('d', { status: 'Sent', sentDay: '2026-12-25' }), make('e', { status: 'Not a failure' })]);
    assert.deepEqual([sorted.waiting, sorted.sent, sorted.settled].map(list => list.map(item => item.activityId)), [['b', 'a'], ['d', 'c'], ['e']]);
  });
  it('puts waiting ones that can be sent before ones a correction took back', () => {
    const make = (activityId: string, extra: Partial<TreatmentFailure>) => ({ ...failure, activityId, ...extra });
    const { waiting } = sortFailures([make('taken back', { dateObserved: '2026-12-01', stillFailure: false }), make('new', {}), make('old', { dateObserved: '2026-12-02' })]);
    assert.deepEqual(waiting.map(item => item.activityId), ['old', 'new', 'taken back']);
  });
});
