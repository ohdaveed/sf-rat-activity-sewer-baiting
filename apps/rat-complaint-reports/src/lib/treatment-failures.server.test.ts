/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real failure list against pretend rows. Nothing leaves this file.
type Row = Record<string, unknown>;
let rows: Row[] = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
let outbox: Array<{ to: string[]; subject: string; html: string }> = [];
let details: Row[] = [];
mock.module('zitejs/email', () => ({ Email: { send: async (email: (typeof outbox)[number]) => { outbox.push(email); return { success: true }; } } }));
mock.module('zitejs/db', () => ({ zite: {
  sql: async ({ query }: { query: string }) => ({ rows: query.includes('"registrationNumber"') ? details : rows }),
  emailRecipients: { findAll: async ({ filters }: { filters: Row }) => ({ records: filters.recipientType === 'Pestec' ? [{ email: 'crew@pestecipm.com' }] : [] }) },
  treatmentFailures: { bulkCreate: async () => ({ records: [] }) },
} }));
const { loadTreatmentFailures, loadRepeatBasins, sendFailureNotice } = await import('./treatment-failures.server');

const corrections = (at: string) => JSON.stringify([{ was: 'Life stage: Larvae', now: 'Life stage: Adults', reason: 'Wrong', by: 'Test', at }]);
const row = (extra: Row): Row => ({ id: 'a1', location: '1 Test St', dateObserved: '2026-12-01', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], olderForm: false, exactSpot: 'NW corner', ...extra });
const sent = { recordId: 'f1', status: 'Sent', sentAt: '2026-12-10T18:00:00.000Z' };

beforeEach(() => { rows = []; details = []; outbox = []; });

describe('failures after a correction', () => {
  it('drops one nobody acted on, and keeps one already sent', async () => {
    rows = [row({ id: 'waiting', mosquitoLifeStage: ['Adults'] }), row({ id: 'sent', mosquitoLifeStage: ['Adults'], ...sent, mosquitoCorrections: corrections('2026-12-11T18:00:00.000Z') })];
    expect(await loadTreatmentFailures()).toMatchObject([{ activityId: 'sent', status: 'Sent', stillFailure: false, correctedAfterSending: true }]);
    expect(await loadRepeatBasins()).toEqual([]);
  });
  it('says nothing about a correction made before sending', async () => {
    rows = [row({ ...sent, mosquitoCorrections: corrections('2026-12-09T18:00:00.000Z') })];
    expect(await loadTreatmentFailures()).toMatchObject([{ stillFailure: true, correctedAfterSending: false }]);
  });
});

describe('the notice Pestec is sent', () => {
  const staffOnly = { technicianName: 'Test Technician', resolutionNote: 'Staff only note' };
  const send = async (extra: Row = {}) => { rows = [row({ ...staffOnly, ...extra })]; expect(await sendFailureNotice('a1', { id: 'u1', email: 'supervisor@sfdph.org' })).toBe('sent'); return outbox[0]!; };
  it('has each product with its registration number, and no staff names or notes', async () => {
    details = [{ reportType: 'Backdated report', product: 'FourStar Briquet', amount: 1, unit: 'Briquets', registration: '83362-3-AA', appliedAt: '2026-12-01T18:15:00.000Z' }];
    const { to, subject, html } = await send();
    expect(to).toEqual(['crew@pestecipm.com']);
    expect(subject).toBe('Mosquito Activity Detected in Catch Basin at 1 Test St');
    for (const part of ['FourStar Briquet, 1 briquet', 'EPA Reg. No. 83362-3-AA', 'Applied Dec 1, 2026, 10:15 AM', 'Backdated Entry']) expect(html).toContain(part);
    for (const secret of ['Technician', 'Staff only', 'supervisor@']) expect(html).not.toContain(secret);
  });
  it('still names the product from the older form, and says None when there was none', async () => {
    details = [{ reportType: 'Field visit', product: null }];
    expect((await send({ pesticide: 'BTI Dunk, 2 briquets' })).html).toContain('BTI Dunk, 2 briquets');
    outbox = [];
    expect((await send()).html).toContain('>None<');
  });
});
