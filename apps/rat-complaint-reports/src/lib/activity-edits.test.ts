/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { recordEdit } from './activity-edits';

const saved = { signs: ['Burrows'], signLevels: { Burrows: 'High' as const }, exactSpot: 'NW corner', details: '', photos: [{ url: 'u1', filename: 'a.jpg' }] };
const by = { name: 'Test Technician', at: '2026-12-24T18:00:00.000Z' };

describe('recordEdit', () => {
  it('keeps only what changed', () => expect(recordEdit(saved, { ...saved, signLevels: { Burrows: 'Low' }, details: 'Fresh' }, [], by)).toEqual([
    { was: 'Signs: Burrows (High) · Staff note: none', now: 'Signs: Burrows (Low) · Staff note: Fresh', by: by.name, at: by.at },
  ]));
  it('names removed and added photos', () => expect(recordEdit(saved, { ...saved, photos: [{ url: 'u2', filename: 'b.jpg' }] }, [], by)![0]).toMatchObject({ was: 'Photos: a.jpg', now: 'Photos: b.jpg' }));
  it('adds nothing when nothing changed', () => expect(recordEdit(saved, { ...saved }, [], by)).toBeNull());
  it('ignores the order of signs and spaces at the ends', () => {
    const two = { ...saved, signs: ['Burrows', 'Droppings'], details: 'Fresh ' };
    expect(recordEdit(two, { ...two, signs: ['Droppings', 'Burrows'], details: 'Fresh' }, [], by)).toBeNull();
  });
  it('keeps an overall level the signs don’t explain', () => {
    const older = { ...saved, signLevels: {}, activityLevel: 'High' };
    expect(recordEdit(older, { ...older, signLevels: { Burrows: 'Low' }, activityLevel: 'Low' }, [], by)![0]).toMatchObject({ was: 'Signs: Burrows · Overall level: High', now: 'Signs: Burrows (Low) · Overall level: Low' });
    // Here the old sign level already says it.
    expect(recordEdit({ ...saved, activityLevel: 'High' }, { ...saved, signLevels: { Burrows: 'Low' }, activityLevel: 'Low' }, [], by)![0].was).toBe('Signs: Burrows (High)');
  });
  it('adds to the history that is already there', () => {
    const first = { was: 'a', now: 'b', by: 'Someone', at: '2026-12-23T18:00:00.000Z' };
    expect(recordEdit(saved, { ...saved, details: 'Fresh' }, [first], by)).toHaveLength(2);
  });
});
