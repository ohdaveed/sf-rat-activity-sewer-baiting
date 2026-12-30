/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';

class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
const { checkAreaEdit, withEditHistory } = await import('./activity-area-save.server');

const record = {
  location: '100 Main St', crossStreet: '1st St', zipCode: '94105', latitude: 37.79, longitude: -122.39,
  signsObserved: ['Burrows'], signLevels: '{"Burrows":"High"}', activityLevel: 'High' as const, exactSpot: 'NW corner', details: null, photos: [{ url: 'u1', filename: 'a.jpg' }],
};
const area = { id: 'a1', ...record } as unknown as Parameters<typeof withEditHistory>[0];
const by = { name: 'Test Technician', at: '2026-12-24T18:00:00.000Z' };
const history = (change: object, from = area) => JSON.parse(withEditHistory(from, { ...record, ...change }, by).activityEdits!);

describe('editing activity from a complaint', () => {
  it('keeps the old address, and adds nothing when nothing changed', () => {
    expect(history({ location: '200 Main St' })[0]).toMatchObject({ was: 'Address: 100 Main St, near 1st St, 94105', now: 'Address: 200 Main St, near 1st St, 94105' });
    expect(withEditHistory(area, record, by)).not.toHaveProperty('activityEdits');
  });
  it('keeps the old pin, and ignores a move too small to see', () => {
    expect(history({ latitude: 37.8 })[0]).toMatchObject({ was: 'Pin: 37.79000, -122.39000', now: 'Pin: 37.80000, -122.39000' });
    expect(withEditHistory(area, { ...record, latitude: 37.790001 }, by)).not.toHaveProperty('activityEdits');
  });
  it('does not call the exact spot changed when an older page leaves it out', () => {
    const { exactSpot: _, ...older } = record;
    expect(withEditHistory(area, older, by)).not.toHaveProperty('activityEdits');
  });
  it('adds to edits made elsewhere', () => {
    const edited = { ...area, activityEdits: JSON.stringify([{ was: 'a', now: 'b', by: 'x', at: 'y' }]) };
    expect(history({ details: 'Fresh' }, edited)).toHaveLength(2);
  });
});

describe('the same rules as the edit form', () => {
  const none = { ...record, signsObserved: [], signLevels: null, activityLevel: null };
  it('refuses a stale page, but not one opened before pages sent what they saw', () => {
    const edited = { ...area, activityEdits: JSON.stringify([{ was: 'a', now: 'b', by: 'x', at: 'y' }]) };
    expect(() => checkAreaEdit(edited, record, 0)).toThrow('Someone else just changed this');
    expect(checkAreaEdit(edited, record, 1)).toMatchObject(record);
    expect(checkAreaEdit(edited, record, undefined)).toMatchObject(record);
  });
  it('never makes older activity disappear, and refuses clearing all signs on modern rat activity', () => {
    expect(() => checkAreaEdit(area, none, 0)).toThrow('Choose at least one sign.');
    expect(() => checkAreaEdit({ ...area, groupKey: 'g1', pestsObserved: ['Rats'], signsObserved: ['Droppings'] }, none, 0)).toThrow('Choose at least one sign.');
    expect(checkAreaEdit({ ...area, noActivityObserved: true, signsObserved: [], activityLevel: undefined }, none, 0)).toMatchObject(none);
  });
  it('marks a mosquito report as rats when a sign is added, and reverts cleanly when signs are cleared', () => {
    expect(checkAreaEdit({ ...area, signsObserved: [], pestsObserved: ['Mosquitoes'], treatmentPoint: 'None' }, record, 0)).toMatchObject({ pestsObserved: ['Mosquitoes', 'Rats'], treatmentPoint: null });
    expect(checkAreaEdit({ ...area, groupKey: 'g1', signsObserved: ['Droppings'], pestsObserved: ['Mosquitoes', 'Rats'], treatmentPoint: '' }, none, 0)).toMatchObject({ pestsObserved: ['Mosquitoes'], treatmentPoint: 'None' });
    expect(checkAreaEdit({ ...area, groupKey: 'g1', signsObserved: ['Droppings'], pestsObserved: ['Rats'], otherActivity: MOSQUITO_LARVAE_CATCH_BASIN_TAG, treatmentPoint: '' }, none, 0)).toMatchObject({ pestsObserved: [], treatmentPoint: 'None' });
  });
  it('keeps the level of older activity saved without signs', () => {
    expect(checkAreaEdit({ ...area, groupKey: 'g1', pestsObserved: ['Rats'], signsObserved: [], signLevels: undefined }, { ...none, details: 'Fresh' }, 0)).toMatchObject({ activityLevel: 'High', details: 'Fresh' });
  });
});
