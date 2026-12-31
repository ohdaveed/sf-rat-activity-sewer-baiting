import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { median, responsePeriod, responseWeeks, withEveryMonth, withEveryWeek } from './pestec-response';

const today = '2026-12-22';
const period = (requests: Array<[string, string]>) =>
  responsePeriod(requests.map(([sentDay, firstVisitDay]) => ({ sentDay, firstVisitDay })), '2026-10-01', today, today);

describe('responsePeriod', () => {
  it('counts late requests with no answer against the target', () => {
    assert.deepEqual(period([['2026-10-02', '2026-10-08'], ['2026-10-03', '2026-11-12'], ['2026-10-26', '']]), { due: 3, withinTarget: 1, unanswered: 1, medianDays: 23 });
  });
  it('leaves out requests still inside their 30 days, even answered ones', () => {
    assert.deepEqual(period([['2026-12-20', '2026-12-21'], ['2026-12-01', '']]), { due: 0, withinTarget: 0, unanswered: 0, medianDays: 1 });
  });
  it('counts a request the day after its target day, not on it', () => {
    assert.equal(period([['2026-11-22', '']]).due, 0);
    assert.equal(period([['2026-11-21', '']]).due, 1);
  });
  it('accepts an answer on day 30 and not on day 31', () => {
    assert.equal(period([['2026-11-01', '2026-12-01']]).withinTarget, 1);
    assert.equal(period([['2026-11-01', '2026-12-02']]).withinTarget, 0);
  });
  it('counts a request in the period it was due, so the last 30 days are never empty', () => {
    const requests = [{ sentDay: '2026-11-01', firstVisitDay: '2026-11-05' }];
    assert.deepEqual(responsePeriod(requests, '2026-11-23', today, today), { due: 1, withinTarget: 1, unanswered: 0, medianDays: null });
    assert.equal(responsePeriod(requests, '2026-10-24', '2026-11-22', today).due, 0);
  });
  it('handles no requests', () => {
    assert.deepEqual(period([]), { due: 0, withinTarget: 0, unanswered: 0, medianDays: null });
  });
});

describe('responseWeeks', () => {
  it('keeps weeks with nothing answered and counts what is waiting', () => {
    const requests = [{ sentDay: '2026-12-16', firstVisitDay: '' }, { sentDay: '2026-12-07', firstVisitDay: '2026-12-10' }, { sentDay: '2026-12-13', firstVisitDay: '' }];
    assert.deepEqual(responseWeeks(requests, '2026-10-01', today), [
      { week: '2026-12-07', medianDays: 3, answered: 1, waiting: 1 },
      { week: '2026-12-14', medianDays: null, answered: 0, waiting: 1 },
      { week: '2026-12-21', medianDays: null, answered: 0, waiting: 0 },
    ]);
  });
  it('has nothing to show when nothing was sent', () => { assert.deepEqual(responseWeeks([], '2026-10-01', today), []); });
});

describe('withEveryWeek', () => {
  const fill = (weeks: string[], to: string) => withEveryWeek(weeks.map(week => ({ week, n: 1 })), to, week => ({ week, n: 0 })).map(row => `${row.week}:${row.n}`);
  it('adds the empty weeks between two weeks and up to the end of the period', () => {
    assert.deepEqual(fill(['2026-11-23', '2026-12-14'], '2026-12-25'), ['2026-11-23:1', '2026-11-30:0', '2026-12-07:0', '2026-12-14:1', '2026-12-21:0']);
  });
  it('starts at the first week with data, across a clock change and a new year', () => {
    assert.deepEqual(fill(['2026-10-26'], '2026-11-09'), ['2026-10-26:1', '2026-11-02:0', '2026-11-09:0']);
    assert.deepEqual(fill(['2026-12-28'], '2027-01-04'), ['2026-12-28:1', '2027-01-04:0']);
  });
  it('keeps no weeks when there is no data', () => { assert.deepEqual(fill([], '2026-12-25'), []); });
});

it('median averages the middle two', () => { assert.equal(median([9, 1, 4, 6]), 5); });

describe('withEveryMonth', () => {
  it('adds the empty months up to the end of the period, across a new year', () => {
    const months = withEveryMonth([{ week: '2026-10-01', n: 1 }, { week: '2027-01-01', n: 1 }], '2027-02-01', week => ({ week, n: 0 }));
    assert.deepEqual(months.map(row => `${row.week}:${row.n}`), ['2026-10-01:1', '2026-11-01:0', '2026-12-01:0', '2027-01-01:1', '2027-02-01:0']);
  });
});
