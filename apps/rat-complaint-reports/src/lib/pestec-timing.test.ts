import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstSentAt, pestecTiming, wasSentBefore } from './pestec-timing';

describe('pestecTiming', () => {
  const now = new Date('2026-12-22T20:00:00Z');
  const request = { sentToPestecAt: '2026-12-02T18:00:00Z', emailFirstOpenedAt: '', acknowledgedAt: '', pestecVisits: [] };
  it('marks an unanswered request late', () => {
    const timing = pestecTiming({ ...request, pestecStatus: 'Awaiting Pestec' }, now);
    assert.equal(timing.overdue, true);
    assert.equal(timing.acknowledgementLate, true);
  });
  it('never marks a closed request late', () => {
    const timing = pestecTiming({ ...request, pestecStatus: 'Closed' }, now);
    assert.equal(timing.overdue, false);
    assert.equal(timing.acknowledgementLate, false);
  });
});

describe('when a request was first sent', () => {
  const day = (sentToPestecAt: string, pestecLinkExpiresAt: string) => firstSentAt({ sentToPestecAt, pestecLinkExpiresAt }).slice(0, 10);
  // A link sent on December 1, 2026 stops on March 31, 2027.
  const expires = '2027-03-31T18:00:00.000Z';
  it('is read from the link, which keeps its end date on a resend', () => {
    assert.equal(day('2026-12-01T18:00:03Z', expires), '2026-12-01');
    assert.equal(day('2026-12-20T18:00:00Z', expires), '2026-12-01');
  });
  it('still works after a late resend gave the link more time', () => {
    assert.equal(day('2027-03-25T18:00:00Z', '2027-07-29T18:00:00.000Z'), '2026-12-01');
  });
  it('is the last send when there is no link to go by', () => assert.equal(day('2026-12-20T18:00:00Z', ''), '2026-12-20'));
  it('is empty when the request was only test sent', () => assert.equal(day('', expires), ''));
  it('counts a request as earlier even when it was sent again later', () => {
    const resent = { sentToPestecAt: '2026-12-20T18:00:00Z', pestecLinkExpiresAt: expires };
    assert.equal(wasSentBefore([resent], '2026-12-10T18:00:00Z'), true);
    assert.equal(wasSentBefore([resent], '2026-11-30T18:00:00Z'), false);
    assert.equal(wasSentBefore([{ sentToPestecAt: null, pestecLinkExpiresAt: expires }], '2026-12-10T18:00:00Z'), false);
  });
});
