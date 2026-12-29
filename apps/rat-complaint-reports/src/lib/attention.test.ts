/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { countLabel, countRequests, countToReview, reviewWaiting, shownCount, withoutComplaintText } from './attention';

const now = new Date('2026-12-24T18:00:00Z');
const row = (extra = {}) => ({ sentToPestecAt: '2026-12-23T18:00:00Z', emailFirstOpenedAt: '', acknowledgedAt: '', pestecStatus: 'Awaiting Pestec', firstVisitDay: '', unreviewed: 0, hasComplaint: true, ...extra });
const old = '2026-12-01T18:00:00Z';
const zero = { overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, withoutComplaint: 0 };

describe('requests waiting', () => {
  it('counts a request that is both on both lines, and once as late', () => expect(countRequests([row({ sentToPestecAt: old })], now)).toEqual({ ...zero, overdue: 1, notConfirmed: 1, late: 1 }));
  it('tells the two apart', () => {
    expect(countRequests([row({ sentToPestecAt: old, acknowledgedAt: old })], now)).toEqual({ ...zero, overdue: 1, late: 1 });
    expect(countRequests([row({ sentToPestecAt: '2026-12-17T18:00:00Z' })], now)).toEqual({ ...zero, notConfirmed: 1, late: 1 });
  });
  it('ignores new, treated and closed requests', () => expect(countRequests([row(), row({ sentToPestecAt: old, pestecStatus: 'Treated', firstVisitDay: '2026-12-05' }), row({ sentToPestecAt: old, pestecStatus: 'Closed' })], now)).toEqual(zero));
  it('counts late, failed and part-done requests that have no complaint', () => expect(countRequests([
    row({ sentToPestecAt: old, hasComplaint: false }),
    row({ pestecStatus: 'Could not treat', firstVisitDay: '2026-12-24', hasComplaint: false }),
    row({ pestecStatus: 'Responded', firstVisitDay: '2026-12-24', hasComplaint: false }),
  ], now)).toEqual({ overdue: 1, notConfirmed: 1, late: 1, couldNotTreat: 1, withoutComplaint: 3 }));
});

const spot = (extra = {}) => ({ state: 'unsent' as const, treatmentPoint: 'Catch basin', coveredBy: null, pests: ['Rats'], signs: [], otherActivity: '', locationRecordId: 'l1', ...extra });

describe('activity to review', () => {
  it('counts a location once and each pin with no location', () => expect(countToReview([spot(), spot(), spot({ locationRecordId: '' }), spot({ locationRecordId: '' }), spot({ locationRecordId: 'l2', state: 'sent' })])).toBe(3));
});

describe('the line at the top of Review', () => {
  it('adds up to the number in the menu', () => {
    const spots = [spot(), spot(), spot({ locationRecordId: 'l2' }), spot({ locationRecordId: '' })];
    const failures = 73;
    // One location is ready, the other is on a request not sent yet, and one pin has no location.
    expect(reviewWaiting({ ready: 1, onUnsentRequest: 1, needsLocation: 1, failures })).toEqual({
      total: countToReview(spots) + failures,
      parts: '1 ready to send, 1 on a request not sent yet, 1 needs a location, 73 treatment failures',
    });
  });
  it('leaves out what has nothing waiting', () => {
    expect(reviewWaiting({ ready: 2, onUnsentRequest: 0, needsLocation: 8, failures: 1 }).parts).toBe('2 ready to send, 8 need a location, 1 treatment failure');
    expect(reviewWaiting({ ready: 0, onUnsentRequest: 0, needsLocation: 0, failures: 0 })).toEqual({ total: 0, parts: '' });
  });
});

describe('the count on Review', () => {
  it('keeps the label short', () => expect([0, 1, 99, 100].map(countLabel)).toEqual(['', '1', '99', '99+']));
});

describe('the line on Needs attention', () => {
  it('names requests the queue cannot show', () => {
    expect(withoutComplaintText(0)).toBe('');
    expect(withoutComplaintText(1)).toBe('1 request with no complaint also needs attention.');
    expect(withoutComplaintText(3)).toBe('3 requests with no complaint also need attention.');
  });
});

describe('shownCount', () => {
  it('leaves out demo records only while they are hidden', () => {
    expect(shownCount({ count: 16, demo: 11 }, false)).toBe(16);
    expect(shownCount({ count: 16, demo: 11 }, true)).toBe(5);
  });
  it('is nothing while the count loads', () => expect(shownCount(undefined, true)).toBe(0));
});
