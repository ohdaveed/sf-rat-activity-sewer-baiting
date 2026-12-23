import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, calendarDay, isOverdue, noticeNumberFor, noticeRows, sortFailures, type TreatmentFailure } from './treatment-failures';

const failure: TreatmentFailure = {
  activityId: '11111111-2222-3333-4444-5555abcdef01', recordId: '', noticeNumber: 'TF-261222-CDEF01', status: 'Waiting', location: '100 Test St', crossStreet: 'Mission St', zipCode: '94103', exactSpot: 'NW corner',
  latitude: 37.76, longitude: -122.42, dateObserved: '2026-12-22', lifeStages: ['Larvae', 'Pupae'], level: 'High', pesticide: 'FourStar Briquet, 1 Briquets', photos: [{ url: 'https://example.com/a.jpg', filename: 'a.jpg' }], photoSkipped: false,
  technicianName: 'Test Technician', sentDay: '', dueDate: '', resolutionNote: 'Staff only note',
};

describe('treatment failures', () => {
  it('gives the same activity the same notice number', () => {
    assert.equal(noticeNumberFor(failure.activityId, failure.dateObserved), 'TF-261222-CDEF01');
  });
  it('reads a date field as the day it was saved', () => {
    assert.equal(calendarDay('2026-12-29 00:00:00+00'), '2026-12-29');
    assert.equal(calendarDay(null), '');
  });
  it('is due in 7 days, across a year end', () => {
    assert.equal(addDays('2026-12-29', 7), '2027-01-05');
  });
  it('is late only after the due date, and only while it is sent', () => {
    const sent = { status: 'Sent' as const, dueDate: '2026-12-29' };
    assert.equal(isOverdue(sent, '2026-12-29'), false);
    assert.equal(isOverdue(sent, '2026-12-30'), true);
    assert.equal(isOverdue({ ...sent, status: 'Resolved' }, '2026-12-30'), false);
  });
  it('tells Pestec the place and finding, never a name or a staff note', () => {
    const rows = noticeRows(failure, '2026-12-29');
    const said = rows.flat().join('|');
    for (const part of ['100 Test St, near Mission St, 94103', 'NW corner', 'Live mosquito larvae and pupae in catch basin water', 'High', 'FourStar Briquet, 1 Briquets', '1 attached']) assert.ok(said.includes(part), part);
    assert.ok(!said.includes('Technician') && !said.includes('Staff only'));
  });
  it('tells Pestec when a catch basin is a repeat', () => {
    assert.ok(!noticeRows(failure, '2026-12-29').some(([label]) => label === 'Previous findings at this catch basin'));
    assert.deepEqual(noticeRows(failure, '2026-12-29', ['NW corner: found 2 times']).find(([label]) => label === 'Previous findings at this catch basin'), ['Previous findings at this catch basin', 'NW corner: found 2 times']);
    assert.deepEqual(noticeRows(failure, '2026-12-29').find(([label]) => label === 'Finding'), ['Finding', 'Live mosquito larvae and pupae in catch basin water']);
  });
  it('puts the oldest waiting and the soonest due first', () => {
    const make = (activityId: string, extra: Partial<TreatmentFailure>) => ({ ...failure, activityId, ...extra });
    const sorted = sortFailures([make('a', {}), make('b', { dateObserved: '2026-12-01' }), make('c', { status: 'Sent', dueDate: '2026-12-30' }), make('d', { status: 'Sent', dueDate: '2026-12-25' }), make('e', { status: 'Not a failure' })]);
    assert.deepEqual([sorted.waiting, sorted.sent, sorted.settled].map(list => list.map(item => item.activityId)), [['b', 'a'], ['d', 'c'], ['e']]);
  });
});
