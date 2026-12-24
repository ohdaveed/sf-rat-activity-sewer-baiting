/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { MosquitoForm } from './mosquito-correction';

// Runs the real save against a pretend database. Nothing leaves this file.
type Row = Record<string, any>;
let area: Row;
let supervisor = false;
let request: Row | undefined;
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => { throw new Error('A correction must not send email.'); } } }));
mock.module('zitejs/db', () => ({ zite: {
  sql: async () => ({ rows: supervisor ? [{}] : [] }),
  activityAreas: { findOne: async () => area, update: async ({ record }: { record: Row }) => Object.assign(area, record) },
  sewerBaitingRequests: { findOne: async () => request },
} }));
const { correctMosquitoReport } = await import('./mosquito-correction.server');

const TAG = 'Catch basin: mosquito larvae observed';
const user = { id: 'u1', email: 'tech@example.com', name: 'Test Technician' };
const answers: MosquitoForm = { observedAt: '2026-12-20T18:30:00.000Z', standingWater: 'Yes', waterSources: ['Catch basin'], waterOther: '', lifeStages: ['Larvae'], level: 'High', sides: ['NW corner'], spotNote: '' };
const save = (change: Partial<MosquitoForm> = {}, seen = 0, who = user) => correctMosquitoReport({ id: 'a1', seen, answers: { ...answers, ...change }, reason: 'Wrong' }, who);

beforeEach(() => {
  supervisor = false;
  request = undefined;
  area = {
    id: 'a1', addedBy: ['u1'], mosquitoReportType: 'Field visit', mosquitoObservedAt: '2026-12-20T18:30:42.000Z', dateObserved: '2026-12-20', mosquitoStandingWater: 'Yes', standingWaterSource: 'Catch basin',
    mosquitoLifeStage: ['Adults'], mosquitoLevel: 'High', exactSpot: 'NW corner', pestsObserved: ['Mosquitoes'], signsObserved: [], otherActivity: null,
  };
});

describe('saving a mosquito correction', () => {
  it('turns adults into a treatment failure and keeps the old answer', async () => {
    expect(await save()).toEqual({ newFailure: true });
    expect(area).toMatchObject({ mosquitoLifeStage: ['Larvae'], otherActivity: TAG, mosquitoObservedAt: '2026-12-20T18:30:42.000Z' });
    expect(JSON.parse(area.mosquitoCorrections)).toMatchObject([{ was: 'Life stage: Adults', now: 'Life stage: Larvae', by: 'Test Technician', reason: 'Wrong' }]);
  });
  it('refuses a stranger, a stale page and no change', async () => {
    await expect(save({}, 0, { ...user, id: 'u2' })).rejects.toThrow('Only the technician');
    await save();
    await expect(save({ level: 'Low' }, 0)).rejects.toThrow('Someone else just corrected this');
    await expect(save({}, 1)).rejects.toThrow('Nothing was changed');
    supervisor = true;
    await save({ level: 'Low' }, 1, { ...user, id: 'u2' });
    expect(area.mosquitoLevel).toBe('Low');
  });
  it('never lets an older larvae record pass for rats', async () => {
    Object.assign(area, { mosquitoReportType: null, mosquitoObservedAt: null, mosquitoLifeStage: [], standingWaterSource: null, mosquitoStandingWater: null, pestsObserved: [], otherActivity: `${TAG}\nNear a drain` });
    expect(await save({ lifeStages: ['Adults'], observedAt: '2026-12-19T18:30:00.000Z' })).toEqual({ newFailure: false });
    expect(area).toMatchObject({ pestsObserved: ['Mosquitoes'], otherActivity: 'Near a drain', mosquitoReportType: 'Field visit', dateObserved: '2026-12-19' });
  });
  it('moves the day only when no rats were logged', async () => {
    area.pestsObserved = ['Rats', 'Mosquitoes'];
    await save({ observedAt: '2026-12-18T18:30:00.000Z' });
    expect(area).toMatchObject({ mosquitoObservedAt: '2026-12-18T18:30:00.000Z', dateObserved: '2026-12-20' });
  });
  it('keeps the corner of activity on a baiting request, but corrects the rest', async () => {
    area.sewerBaitingRequests = ['r1'];
    request = { id: 'r1' };
    await expect(save({ sides: ['SE corner'] })).rejects.toThrow('on a baiting request');
    await save();
    expect(area.mosquitoLifeStage).toEqual(['Larvae']);
  });
});
