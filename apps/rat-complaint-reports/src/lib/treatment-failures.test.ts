import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, calendarDay, noticeNumberFor, sortFailures, type TreatmentFailure } from './treatment-failures';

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
  it('puts the oldest waiting and the oldest sent first', () => {
    const make = (activityId: string, extra: Partial<TreatmentFailure>) => ({ ...failure, activityId, ...extra });
    const sorted = sortFailures([make('a', {}), make('b', { dateObserved: '2026-12-01' }), make('c', { status: 'Sent', sentDay: '2026-12-30' }), make('d', { status: 'Sent', sentDay: '2026-12-25' }), make('e', { status: 'Not a failure' })]);
    assert.deepEqual([sorted.waiting, sorted.sent, sorted.settled].map(list => list.map(item => item.activityId)), [['b', 'a'], ['d', 'c'], ['e']]);
  });
});
