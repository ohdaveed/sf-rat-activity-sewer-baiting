import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { areaInstruction, emptyLocation, locationSchema, placedSource, structureKey, structuresAddedSince, structuresToTreat } from './pestec-form';

const problems = (row: Parameters<typeof emptyLocation>[0]) => {
  const result = locationSchema.safeParse(emptyLocation({ location: '100 Main St', baitProduct: 'Contrac', ...row }));
  return result.success ? [] : result.error.issues.map(issue => issue.path.join('.'));
};

describe('a location Pestec could not bait', () => {
  it('requires a brief explanation, not just DPH’s prefilled spot', () => {
    assert.deepEqual(problems({ treated: 'Not baited', structureType: 'Burrow', notes: '' }), ['notes']);
    assert.deepEqual(problems({ treated: 'Not baited', structureType: 'Burrow', notes: 'Spot from DPH: in tree well' }), ['notes']);
    assert.deepEqual(problems({ treated: 'Not baited', structureType: 'Burrow', notes: 'Access was blocked' }), []);
  });
});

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

describe('a source placed on the map', () => {
  const request = {
    sourceType: 'Catch basin', areaFeet: null, locationOfSewer: '100 Main St', crossStreet: '16th St & Mission St', zipCode: '94103',
    latitude: 37.765, longitude: -122.42, exactSpot: 'NW corner', dateActivityObserved: '2026-12-20',
  };
  it('gets one card, like a logged catch basin', () => {
    const spot = placedSource(request)!;
    assert.deepEqual(structuresToTreat([spot]), [{ structureType: 'Catch basin', location: '100 Main St, near 16th St & Mission St, 94103', exactSpot: 'NW corner', latitude: 37.765, longitude: -122.42 }]);
    assert.deepEqual([spot.activity, spot.sentBefore, spot.time, spot.severity, spot.exactSpot, spot.date], ['Activity nearby', false, '', '', 'NW corner', '2026-12-20']);
  });
  it('is not listed for an area, or for a request made from logged activity', () => {
    assert.equal(placedSource({ ...request, sourceType: 'Area' }), null);
    assert.equal(placedSource({ ...request, sourceType: null }), null);
  });
  it('tells crews to search an area', () => {
    assert.equal(areaInstruction({ ...request, sourceType: 'Area', areaFeet: 150 }), 'Check catch basins and PG&E vaults within 150 feet of 16th St & Mission St. Add a card for each one you check.');
    assert.equal(areaInstruction(request), '');
  });
});
