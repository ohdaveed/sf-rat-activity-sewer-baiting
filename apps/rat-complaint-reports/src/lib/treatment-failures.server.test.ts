/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real failure list against pretend rows. Nothing leaves this file.
type Row = Record<string, unknown>;
let rows: Row[] = [];
/** When set, the list is read a page at a time from these, in id order. */
let table: Row[] | null = null;
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
let outbox: Array<{ to: string[]; subject: string; html: string }> = [];
let details: Row[] = [];
mock.module('zitejs/email', () => ({ Email: { send: async (email: (typeof outbox)[number]) => { outbox.push(email); return { success: true }; } } }));
mock.module('zitejs/db', () => ({ zite: {
  sql: async ({ query, params }: { query: string; params: string[] }) => {
    if (table) return { rows: table.filter(item => String(item.id) > (params[0] ?? '')).slice(0, Number(/LIMIT (\d+)/.exec(query)![1])) };
    return { rows: query.includes('"registrationNumber"') ? details : rows };
  },
  emailRecipients: { findAll: async ({ filters }: { filters: Row }) => ({ records: filters.recipientType === 'Pestec' ? [{ email: 'crew@pestecipm.com' }] : [] }) },
  treatmentFailures: { bulkCreate: async () => ({ records: [] }) },
} }));
const { sfToday } = await import('./complaint-status.server');
const { addDays } = await import('./treatment-failures');
const { loadTreatmentFailures, loadRepeatBasins, sendFailureNotice } = await import('./treatment-failures.server');

const corrections = (at: string) => JSON.stringify([{ was: 'Life stage: Larvae', now: 'Life stage: Adults', reason: 'Wrong', by: 'Test', at }]);
const row = (extra: Row): Row => ({ id: 'a1', location: '1 Test St', dateObserved: '2026-12-01', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], olderForm: false, exactSpot: 'NW corner', ...extra });
const sent = { recordId: 'f1', status: 'Sent', sentAt: '2026-12-10T18:00:00.000Z' };

beforeEach(() => { rows = []; table = null; details = []; outbox = []; });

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

describe('a failure from the older form with no date', () => {
  it('counts on the day it was logged', async () => {
    const pin = { latitude: 37.76, longitude: -122.42 };
    const [day, today] = [addDays(sfToday(), -20), sfToday()];
    // 3 AM UTC is still the day before in San Francisco.
    rows = [row({ ...pin, id: 'undated', dateObserved: null, loggedAt: `${addDays(day, 1)}T03:00:00.000Z` }), row({ ...pin, id: 'dated', dateObserved: today })];
    expect((await loadTreatmentFailures()).find(item => item.activityId === 'undated')!.dateObserved).toBe(day);
    expect((await loadRepeatBasins()).map(basin => [basin.confirmed, basin.days])).toEqual([[true, [day, today]]]);
  });
});

describe('a failure entered later', () => {
  it('is marked backdated, and one logged on the spot is not', async () => {
    rows = [row({ id: 'late', reportType: 'Backdated report' }), row({ id: 'live', reportType: 'Field visit' }), row({ id: 'older' })];
    expect((await loadTreatmentFailures()).map(item => [item.activityId, item.backdated])).toEqual([['late', true], ['live', false], ['older', false]]);
  });
});

describe('the whole list', () => {
  const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
  it('finds an old failure behind any number of other catch basin reports', async () => {
    table = Array.from({ length: 2500 }, (_, n) => row({ id: id(n + 1), mosquitoLifeStage: ['Adults'] }));
    table[10] = row({ id: id(11), ...sent });
    table[2100] = row({ id: id(2101) });
    table[2400] = row({ id: id(2401) });
    expect((await loadTreatmentFailures()).map(item => item.activityId)).toEqual([id(11), id(2101), id(2401)]);
  });
});

describe('the notice Pestec is sent', () => {
  const staffOnly = { technicianName: 'Test Technician', resolutionNote: 'Staff only note' };
  const send = async (extra: Row = {}) => { rows = [row({ ...staffOnly, ...extra })]; expect(await sendFailureNotice('a1', { id: 'u1', email: 'supervisor@sfdph.org' })).toBe('sent'); return outbox[0]!; };
  it('has each product with its registration number, and no staff names or notes', async () => {
    details = [{ reportType: 'Backdated report', product: 'FourStar Briquet', amount: 1, unit: 'Briquets', registration: '83362-3-AA', appliedAt: '2026-12-01T18:15:00.000Z' }];
    const { to, subject, html } = await send();
    expect(to).toEqual(['crew@pestecipm.com']);
    expect(subject).toBe('Mosquito activity detected in catch basin at 1 Test St');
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
