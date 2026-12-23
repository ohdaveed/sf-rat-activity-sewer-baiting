import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasRats, isOtherPestsOnly, joinPlaces, pestDetails, readPestDetails, sideAndNote } from './pest-details';

const none = { mosquitoReportType: '', mosquitoStandingWater: '', standingWaterSource: '', mosquitoLifeStage: [], mosquitoLevel: '', pesticideProduct: '', pesticideAmount: null, pesticideUnit: '', cockroachLocation: '', otherPest: '' };

describe('joinPlaces', () => {
  it('lists the choices, with the description after Other', () => {
    assert.equal(joinPlaces(['Bucket', 'Planter'], 'ignored'), 'Bucket, Planter');
    assert.equal(joinPlaces(['Bucket', 'Other'], ' birdbath '), 'Bucket, Other: birdbath');
    assert.equal(joinPlaces([], ''), '');
  });
});

describe('sideAndNote', () => {
  it('puts the corner first', () => {
    assert.equal(sideAndNote('NW corner', ' by the bus stop '), 'NW corner, by the bus stop');
    assert.equal(sideAndNote('NW corner', ''), 'NW corner');
    assert.equal(sideAndNote('', 'Mid-street'), 'Mid-street');
  });
});

describe('pestDetails', () => {
  it('is empty when nothing was recorded', () => {
    assert.deepEqual(pestDetails({ ...none, pests: ['Rats'] }), []);
  });
  it('sums up each pest in one line', () => {
    assert.deepEqual(pestDetails({
      ...none, pests: ['Mosquitoes', 'Cockroaches', 'Other pest'], standingWaterSource: 'Bucket, Drain', mosquitoLifeStage: ['Larvae', 'Adults'], mosquitoLevel: 'High',
      pesticideProduct: 'Briquets XR', pesticideAmount: 1.5, pesticideUnit: 'oz', cockroachLocation: 'Catch basin', otherPest: 'Mice',
    }), [
      'Mosquitoes: larvae, adults · High · Water in: Bucket, Drain · Pesticide applied: Briquets XR, 1.5 oz',
      'Cockroaches in: Catch basin',
      'Other pest: Mice',
    ]);
  });
  it('says when no pesticide was applied', () => {
    assert.deepEqual(pestDetails({ ...none, pests: ['Mosquitoes'], mosquitoLifeStage: ['Pupae'], mosquitoLevel: 'Low', standingWaterSource: 'Tire' }), ['Mosquitoes: pupae · Low · Water in: Tire · No pesticide applied']);
  });
});

describe('hasRats', () => {
  it('leaves out reports of only other pests', () => {
    assert.equal(hasRats(['Mosquitoes'], []), false);
    assert.equal(hasRats(['Cockroaches', 'Other pest'], []), false);
  });
  it('keeps rats, mice, any rodent sign, and old records that named no pest', () => {
    assert.equal(hasRats(['Rats', 'Mosquitoes'], []), true);
    assert.equal(hasRats(['Mice'], []), true);
    assert.equal(hasRats(['Cockroaches'], ['Droppings']), true);
    assert.equal(hasRats([], []), true);
  });
});

describe('isOtherPestsOnly', () => {
  const mosquitoes = { pests: ['Mosquitoes'], signs: [], treatmentPoint: 'None' };
  it('is for other pests with nothing to treat', () => {
    assert.equal(isOtherPestsOnly(mosquitoes), true);
    assert.equal(isOtherPestsOnly({ ...mosquitoes, pests: ['Rats', 'Mosquitoes'] }), false);
  });
  it('keeps an older report where Pestec has, or may have, something to treat', () => {
    assert.equal(isOtherPestsOnly({ ...mosquitoes, pests: ['Cockroaches'], treatmentPoint: 'Catch basin' }), false);
    assert.equal(isOtherPestsOnly({ ...mosquitoes, pests: ['Cockroaches'], treatmentPoint: '' }), false);
  });
});

describe('readPestDetails', () => {
  it('reads a saved record, with a number sent as text', () => {
    const read = readPestDetails({ mosquitoLifeStage: ['Larvae'], mosquitoLevel: 'Low', pesticideAmount: '1.50', pesticideUnit: 'oz', cockroachLocation: null }, ['Mosquitoes'], 'old note');
    assert.deepEqual([read.mosquitoLifeStage, read.pesticideAmount, read.cockroachLocation, read.otherPest], [['Larvae'], 1.5, '', '']);
  });
  it('is empty for records from before these questions', () => {
    assert.deepEqual(readPestDetails({}, [], ''), none);
  });
});
