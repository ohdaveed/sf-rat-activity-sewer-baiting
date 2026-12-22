import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptyLocation, locationSchema, structureKey, structuresAddedSince, structuresToTreat } from './pestec-form';

const problems = (row: Parameters<typeof emptyLocation>[0]) => {
  const result = locationSchema.safeParse(emptyLocation({ location: '100 Main St', baitProduct: 'Contrac', ...row }));
  return result.success ? [] : result.error.issues.map(issue => issue.path.join('.'));
};

describe('a treated burrow', () => {
  it('skips the questions that only fit a sewer', () => {
    assert.deepEqual(problems({ structureType: 'Burrow' }), []);
  });
  it('still needs a product, and a unit when an amount is given', () => {
    assert.deepEqual(problems({ structureType: 'Burrow', baitProduct: '' }), ['baitProduct']);
    assert.deepEqual(problems({ structureType: 'Burrow', baitPlaced: 2 }), ['baitUnit']);
  });
  it('leaves the sewer questions required for a catch basin', () => {
    assert.deepEqual(problems({ structureType: 'Catch basin' }), ['baitEaten', 'baitPlaced', 'baitConsumed', 'baitUnit', 'standingWater']);
  });
});

describe('structuresToTreat', () => {
  const spot = (treat: string, sentBefore = false) => ({ treat, sentBefore, address: '100 Main St', latitude: 37.79, longitude: -122.39 });
  it('makes a card for each new treatment point only', () => {
    const cards = structuresToTreat([spot('Burrow'), spot('None'), spot(''), spot('Catch basin', true), spot('Sewer manhole')]);
    assert.deepEqual(cards.map(card => card.structureType), ['Burrow', 'Sewer manhole']);
  });
  it('finds what was added after a draft was saved, repeats included', () => {
    const before = structuresToTreat([spot('Burrow')]);
    const now = structuresToTreat([spot('Burrow'), spot('Burrow'), spot('Catch basin')]);
    assert.deepEqual(structuresAddedSince(before.map(structureKey), now).map(item => item.structureType), ['Burrow', 'Catch basin']);
    assert.deepEqual(structuresAddedSince(now.map(structureKey), now), []);
  });
});
