/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';
import type { ActivityEdit } from './logged-activity.server';

// Runs the real save against a pretend database. Nothing leaves this file.
type Row = Record<string, any>;
const ID = '11111111-1111-4111-8111-111111111111';
const photo = { url: 'https://files.test/a.jpg', filename: 'a.jpg' };
let row: Row;
let supervisor = false;
let onRequest = false;
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({ zite: {
  sql: async ({ query }: { query: string }) => {
    if (query.includes('"RequestSupport"')) return { rows: [] };
    if (query.includes('FROM "ActivityAreas" a')) return { rows: row ? [{ ...row, openRequestId: onRequest ? 'r1' : null, sentRequests: 0 }] : [] };
    return { rows: supervisor ? [{}] : [] };
  },
  auth: { findAllUsers: async () => ({ records: [] }) },
  activityAreas: { update: async ({ record }: { record: Row }) => Object.assign(row, record) },
} }));
const { waitsForReview } = await import('./activity-groups');
const { loadReviewSpots } = await import('./activity-spots.server');
const { saveLoggedActivity } = await import('./logged-activity.server');

const save = (change: Partial<ActivityEdit> = {}, who = 'u1') => saveLoggedActivity(
  { activityId: ID, seen: 0, signs: ['Burrows'], signLevels: { Burrows: 'Low' }, exactSpot: '', details: '', photos: [], ...change },
  { id: who, email: 'tech@example.com', name: 'Test Technician' },
);

beforeEach(() => {
  supervisor = false;
  onRequest = false;
  row = {
    id: ID, groupKey: 'g1', addedBy: ['u1'], loggedAt: '2026-12-24T18:00:00.000Z', dateObserved: '2026-12-24', pestsObserved: ['Rats'],
    signsObserved: ['Burrows'], signLevels: '{"Burrows":"Low"}', activityLevel: 'Low', exactSpot: null, details: null, photos: [], photoSkipped: true, otherActivity: null,
  };
});

describe('correcting logged activity', () => {
  it('saves signs, levels, spot, note and photos', async () => {
    await save({ signs: ['Burrows'], signLevels: { Burrows: 'High' }, exactSpot: 'NW corner', details: 'Fresh', photos: [photo] });
    expect(row).toMatchObject({ signsObserved: ['Burrows'], activityLevel: 'High', exactSpot: 'NW corner', details: 'Fresh', photos: [photo], photoSkipped: false });
    expect(JSON.parse(String(row.activityEdits))).toHaveLength(1);
  });
  it('refuses a stale page and an edit that changes nothing', async () => {
    await save({ details: 'Fresh' });
    expect(row.photoSkipped).toBe(true);
    await expect(save({ details: 'Old' })).rejects.toThrow('Someone else just changed this');
    await expect(save({ details: 'Fresh', seen: 1 })).rejects.toThrow('Nothing was changed');
  });
  it('refuses activity on a request, a stranger, and a sign with no level', async () => {
    await expect(save({ signs: ['Burrows'], signLevels: {} })).rejects.toThrow('Choose Low, Moderate or High for: Burrows.');
    onRequest = true;
    await expect(save()).rejects.toThrow('already on a baiting request');
    onRequest = false;
    await expect(save({}, 'u2')).rejects.toThrow('Only the technician who logged this activity, or a supervisor, can change it.');
    supervisor = true;
    await save({ details: 'Fresh' }, 'u2');
    expect(row.details).toBe('Fresh');
  });
  it('refuses clearing all signs on modern or legacy rat-only activity', async () => {
    Object.assign(row, { groupKey: 'g1', pestsObserved: ['Rats'], signsObserved: ['Droppings'], signLevels: '{"Droppings":"Low"}' });
    await expect(save({ signs: [], signLevels: {} })).rejects.toThrow('Choose at least one sign.');
    Object.assign(row, { groupKey: '', pestsObserved: [], signsObserved: ['Droppings'], signLevels: '{"Droppings":"Low"}' });
    await expect(save({ signs: [], signLevels: {} })).rejects.toThrow('Choose at least one sign.');
  });
  it('keeps the level of older activity saved without signs', async () => {
    Object.assign(row, { groupKey: 'g1', pestsObserved: ['Rats'], signsObserved: [], signLevels: null, activityLevel: 'High' });
    await save({ signs: [], signLevels: {}, details: 'Fresh' });
    expect(row.activityLevel).toBe('High');
  });
  it('marks a mosquito report as rats too when a sign is added, and leaves its corner alone', async () => {
    Object.assign(row, { pestsObserved: ['Mosquitoes'], signsObserved: [], exactSpot: 'NW corner' });
    await save({ signs: ['Droppings'], signLevels: { Droppings: 'Low' }, exactSpot: 'NW corner' });
    expect(row.pestsObserved).toEqual(['Mosquitoes', 'Rats']);
    await expect(save({ exactSpot: 'SE corner', seen: 1 })).rejects.toThrow('edit its report in the PUR Log');
  });
  it('puts a mosquito report in Review once it has a rat sign, and takes it back out if the sign was a mistake', async () => {
    Object.assign(row, { pestsObserved: ['Mosquitoes'], signsObserved: [], signLevels: null, activityLevel: null, treatmentPoint: 'None' });
    const waits = async () => waitsForReview((await loadReviewSpots({ ids: [ID] }))[0]);
    await save({ signs: ['Droppings'], signLevels: { Droppings: 'High' } });
    expect(row.treatmentPoint).toBeNull();
    expect(await waits()).toBe(true);
    await save({ signs: [], signLevels: {}, seen: 1 });
    expect(row).toMatchObject({ pestsObserved: ['Mosquitoes'], treatmentPoint: 'None' });
    expect(await waits()).toBe(false);
    expect(JSON.parse(String(row.activityEdits))[0]).toMatchObject({ was: 'Pests: Mosquitoes · Signs: none', now: 'Pests: Mosquitoes, Rats · Signs: Droppings (High)' });
  });
  it('reverts a catch-basin larvae tag report back to other pests only when its rat sign is cleared', async () => {
    Object.assign(row, { pestsObserved: ['Rats'], signsObserved: ['Droppings'], signLevels: '{"Droppings":"High"}', otherActivity: MOSQUITO_LARVAE_CATCH_BASIN_TAG, treatmentPoint: null });
    await save({ signs: [], signLevels: {} });
    expect(row).toMatchObject({ pestsObserved: [], signsObserved: [], treatmentPoint: 'None' });
    expect(waitsForReview((await loadReviewSpots({ ids: [ID] }))[0])).toBe(false);
  });
  it('leaves “nothing to treat” alone on rat activity', async () => {
    row.treatmentPoint = 'None';
    await save({ details: 'Fresh' });
    expect(row.treatmentPoint).toBe('None');
  });
  it('does not add rats to mice, or to older activity that names no pest', async () => {
    row.pestsObserved = ['Mice'];
    await save({ details: 'Fresh' });
    expect(row.pestsObserved).toEqual(['Mice']);
    row.pestsObserved = [];
    await save({ details: 'Older', seen: 1 });
    expect(row.pestsObserved).toEqual([]);
  });
});
