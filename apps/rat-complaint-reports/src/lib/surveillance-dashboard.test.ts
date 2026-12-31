import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { makeMonths, surveillancePeriod, surveillanceCsv, type SurveillanceDashboard } from './surveillance-dashboard';

describe('Surveillance dashboard', () => {
  it('uses San Francisco calendar days and includes today', () => {
    assert.deepEqual(surveillancePeriod(30, new Date('2026-12-30T04:00:00Z')), { today: '2026-12-29', start: '2026-11-30', end: '2026-12-30' });
  });
  it('includes empty months and handles a year boundary', () => {
    assert.deepEqual(makeMonths('2026-11-20', '2027-01-02', [{ month: '2026-12', reports: 2, failures: 1 }]), [
      { month: '2026-11', reports: 0, failures: 0 }, { month: '2026-12', reports: 2, failures: 1 }, { month: '2027-01', reports: 0, failures: 0 },
    ]);
  });
  it('labels practice data and follow-up scope in the export', () => {
    const data: SurveillanceDashboard = { start: '2026-11-01', end: '2026-12-01', today: '2026-11-30', includePractice: true, reports: 1, failures: 0, repeatSites: null, months: [], stages: [], levels: [], sources: [], pesticide: [{ product: 'Test', registration: '', unit: 'oz', total: 0, applications: 1, noAmount: 1 }], followUps: { open: 2, overdue: 1, ready: 0, scope: 'mine' } };
    const csv = surveillanceCsv(data);
    assert.match(csv, /Included/);
    assert.match(csv, /My current follow-ups \(all dates\)/);
    assert.match(csv, /Unavailable/);
  });
});
