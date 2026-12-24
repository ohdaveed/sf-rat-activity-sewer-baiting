/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { withEditHistory } from './activity-area-save.server';

const record = {
  location: '100 Main St', crossStreet: '1st St', zipCode: '94105', latitude: 37.79, longitude: -122.39,
  signsObserved: ['Burrows'], signLevels: '{"Burrows":"High"}', exactSpot: 'NW corner', details: null, photos: [{ url: 'u1', filename: 'a.jpg' }],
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
