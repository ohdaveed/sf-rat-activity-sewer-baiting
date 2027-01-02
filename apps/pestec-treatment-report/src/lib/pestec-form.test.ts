import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { areaInstruction, baitEatenChoices, dropHiddenAnswers, emptyLocation, locationIssues, locationSchema, nextStructure, obstructionChoices, placedSource, quickDays, reasonOf, structureChoices, structureKey, structuresAddedSince, structuresToTreat, submissionSchema, whyNotChoices } from './pestec-form';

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
    assert.deepEqual(problems({ structureType: 'Catch basin' }), ['baitPlaced', 'baitUnit', 'standingWater']);
  });
  it('leaves the bait station and lid answers off its card', () => {
    assert.deepEqual(baitEatenChoices('Burrow'), ['None eaten', '1-25%', '26-50%', '51-75%', '76-100%', 'Not eaten - bait spoiled', 'Could not check']);
    assert.equal(baitEatenChoices('Catch basin').includes('All gone - station empty'), true);
    assert.equal(obstructionChoices('Burrow').includes('Lid stuck or rusted'), false);
    assert.equal(obstructionChoices('Sewer manhole').includes('Lid stuck or rusted'), true);
    const sent = dropHiddenAnswers(emptyLocation({ structureType: 'Burrow', baitProduct: 'Contrac', baitEaten: 'All gone - station empty', obstructed: true, obstructionTypes: ['Lid stuck or rusted', 'Debris or trash'] }));
    assert.deepEqual([sent.baitEaten, sent.obstructionTypes], [null, ['Debris or trash']]);
  });
  it('has no manhole numbers', () => {
    const ids = { structureId: '100001', pucId: 'N-10001' };
    const kept = (structureType: 'Burrow' | 'Sewer manhole') => { const sent = dropHiddenAnswers(emptyLocation({ structureType, ...ids })); return [sent.structureId, sent.pucId]; };
    assert.deepEqual([kept('Burrow'), kept('Sewer manhole')], [['', ''], ['100001', 'N-10001']]);
  });
  it('asks to move a PUC ID out of the node ID box, on the page only', () => {
    const manhole = (structureId: string, pucId = '') => emptyLocation({ structureType: 'Sewer manhole', location: '1 Main St', treated: 'Not baited', notes: 'Access was blocked', standingWater: 'No', structureId, pucId });
    const asked = (row: ReturnType<typeof manhole>) => locationIssues(row, 'Initial baiting').map(([field]) => field);
    assert.deepEqual([asked(manhole('N-11106')), asked(manhole('n-11106')), asked(manhole('100865', 'N-11106')), asked(manhole('', '50018'))], [['structureId'], ['structureId'], [], []]);
    assert.equal(locationSchema.safeParse(manhole('N-11106')).success, true);
  });
  it('can say the burrow does not connect to the sewer, or was not found', () => {
    assert.deepEqual(whyNotChoices('Burrow').slice(0, 2), ["Doesn't connect to the sewer", 'Burrow not found']);
    assert.equal(whyNotChoices('Catch basin').some(reason => /sewer|Burrow/.test(reason)), false);
    assert.equal(reasonOf("Doesn't connect to the sewer. Dry soil, no draft"), "Doesn't connect to the sewer");
    assert.deepEqual(problems({ structureType: 'Burrow', treated: 'Not baited', notes: "Doesn't connect to the sewer." }), []);
  });
});

describe('bait eaten since the last visit', () => {
  const basin = (row: Parameters<typeof emptyLocation>[0] = {}) => emptyLocation({ structureType: 'Catch basin', location: '100 Main St', baitProduct: 'Contrac', baitPlaced: 8, baitUnit: 'oz', standingWater: 'No', ...row });
  const fields = (visitType: string | null, row = basin()) => locationIssues(row, visitType).map(([field]) => field);
  const sends = (visitType: string, row = basin()) => submissionSchema.safeParse({ visit: { visitType, dateResponded: '2026-12-20', pestecTechnician: 'Test Tech', photos: [] }, locations: [row] });
  it('is not asked on a first visit', () => {
    assert.deepEqual(fields('Initial baiting'), []);
    assert.equal(sends('Initial baiting').success, true);
  });
  it('is asked on every later visit, and before the visit type is picked', () => {
    for (const visitType of ['Pulse baiting', 'Recurrent', 'Inspection only', 'Other', null]) assert.deepEqual(fields(visitType), ['baitEaten', 'baitConsumed']);
    const checked = sends('Pulse baiting');
    assert.deepEqual(checked.success ? [] : checked.error.issues.map(issue => issue.path.join('.')), ['locations.0.baitEaten', 'locations.0.baitConsumed']);
    assert.equal(sends('Pulse baiting', basin({ baitEaten: '1-25%', baitConsumed: 2 })).success, true);
    assert.equal(sends('Recurrent', basin({ baitEaten: '1-25%', baitConsumed: 2 })).success, true);
    assert.deepEqual(fields('Pulse baiting', basin({ baitEaten: 'Could not check', baitPlaced: null, baitUnit: null })), []);
  });
  it('can be more than what is placed today', () => {
    const row = basin({ baitEaten: '76-100%', baitPlaced: 4, baitConsumed: 10 });
    assert.deepEqual(fields('Pulse baiting', row), []);
    assert.equal(sends('Pulse baiting', row).success, true);
  });
  it('still refuses amounts below zero or over the limit', () => {
    for (const baitConsumed of [-1, 100001]) assert.equal(sends('Pulse baiting', basin({ baitEaten: '1-25%', baitConsumed })).success, false);
  });
  it('is never needed for a burrow', () => {
    assert.deepEqual(fields('Pulse baiting', basin({ structureType: 'Burrow', baitPlaced: null, baitUnit: null, standingWater: null })), []);
  });
  it('is not saved from a first visit, even if it was typed before the visit type changed', () => {
    const sent = dropHiddenAnswers(basin({ baitEaten: '1-25%', baitConsumed: 2 }), 'Initial baiting');
    assert.deepEqual([sent.baitEaten, sent.baitConsumed, sent.baitPlaced], [null, null, 8]);
    assert.equal(dropHiddenAnswers(basin({ baitEaten: '1-25%', baitConsumed: 2 }), 'Pulse baiting').baitEaten, '1-25%');
  });
});

describe('structureChoices', () => {
  it('offers manholes and tree well burrows, and a catch basin only on a card that has one', () => {
    for (const saved of [null, '', 'Burrow', 'Sewer manhole', 'Other']) assert.deepEqual(structureChoices(saved), ['Sewer manhole', 'Burrow', 'Other']);
    assert.deepEqual(structureChoices('Catch basin'), ['Catch basin', 'Sewer manhole', 'Burrow', 'Other']);
  });
  it('starts a new card with the last answer, unless that was a catch basin', () => {
    assert.deepEqual(['Sewer manhole', 'Burrow', 'Other', 'Catch basin', '', null].map(nextStructure), ['Sewer manhole', 'Burrow', 'Other', null, null, null]);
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
    assert.equal(areaInstruction({ ...request, sourceType: 'Area', areaFeet: 150 }), 'Check sewer manholes within 150 feet of 16th St & Mission St. Add a card for each one you check.');
    assert.equal(areaInstruction(request), '');
  });
});

describe('quickDays', () => {
  it('offers today and yesterday, but never a day before the request', () => {
    assert.deepEqual(quickDays('2026-12-01', '2027-01-01'), { Today: '2027-01-01', Yesterday: '2026-12-31' });
    assert.deepEqual(quickDays('2027-01-01', '2027-01-01'), { Today: '2027-01-01' });
    assert.deepEqual(quickDays(undefined, '2026-12-28'), { Today: '2026-12-28', Yesterday: '2026-12-27' });
  });
});
