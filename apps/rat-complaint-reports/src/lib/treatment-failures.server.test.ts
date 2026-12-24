/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real failure list against pretend rows. Nothing leaves this file.
type Row = Record<string, unknown>;
let rows: Row[] = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({ zite: { sql: async () => ({ rows }) } }));
const { loadTreatmentFailures, loadRepeatBasins } = await import('./treatment-failures.server');

const corrections = (at: string) => JSON.stringify([{ was: 'Life stage: Larvae', now: 'Life stage: Adults', reason: 'Wrong', by: 'Test', at }]);
const row = (extra: Row): Row => ({ id: 'a1', location: '1 Test St', dateObserved: '2026-12-01', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], olderForm: false, exactSpot: 'NW corner', ...extra });
const sent = { recordId: 'f1', status: 'Sent', sentAt: '2026-12-10T18:00:00.000Z' };

beforeEach(() => { rows = []; });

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
