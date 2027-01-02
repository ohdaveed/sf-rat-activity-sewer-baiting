import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pestecTiming } from './pestec-timing';

describe('pestecTiming', () => {
  const now = new Date('2026-12-22T20:00:00Z');
  const request = { sentToPestecAt: '2026-11-18T18:00:00Z', emailFirstOpenedAt: '', acknowledgedAt: '', pestecVisits: [] };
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
