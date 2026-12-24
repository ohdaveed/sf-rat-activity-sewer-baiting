import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { staffPestDetails } from './baiting-logic';
import { hasRats, isOtherPestsOnly, joinPlaces, pestDetails, readPestDetails, sidesAndNote } from './pest-details';

const none = { mosquitoReportType: '', mosquitoStandingWater: '', standingWaterSource: '', mosquitoLifeStage: [], mosquitoLevel: '', pesticide: '', cockroachLocation: '', otherPest: '' };

describe('joinPlaces', () => {
  it('lists the choices, with the description after Other', () => {
    assert.equal(joinPlaces(['Bucket', 'Planter'], 'ignored'), 'Bucket, Planter');
    assert.equal(joinPlaces(['Bucket', 'Other'], ' birdbath '), 'Bucket, Other: birdbath');
    assert.equal(joinPlaces([], ''), '');
  });
});

describe('sidesAndNote', () => {
  it('puts the corner first', () => {
    assert.equal(sidesAndNote(['NW corner'], ' by the bus stop '), 'NW corner, by the bus stop');
    assert.equal(sidesAndNote(['NW corner'], ''), 'NW corner');
    assert.equal(sidesAndNote([], 'Mid-street'), 'Mid-street');
    assert.equal(sidesAndNote(['SE corner', 'NW corner'], ''), 'NW corner, SE corner');
  });
});

describe('pestDetails', () => {
  it('is empty when nothing was recorded', () => {
    assert.deepEqual(pestDetails({ ...none, pests: ['Rats'] }), []);
  });
  it('sums up each pest in one line', () => {
    assert.deepEqual(pestDetails({
      ...none, pests: ['Mosquitoes', 'Cockroaches', 'Other pest'], standingWaterSource: 'Bucket, Drain', mosquitoLifeStage: ['Larvae', 'Adults'], mosquitoLevel: 'High',
      pesticide: 'Briquets XR, 1.5 oz', cockroachLocation: 'Catch basin', otherPest: 'Mice',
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

describe('what staff are told about pesticide', () => {
  const line = (pesticide: unknown) => staffPestDetails({ mosquitoLifeStage: ['Larvae'], pesticide }, ['Mosquitoes'], '')[0];
  it('says larvae were seen when an older form saved only the tag', () => {
    assert.deepEqual(staffPestDetails({ pesticide: undefined }, [], 'Catch basin: mosquito larvae observed'), ['Larvae in catch basin']);
    assert.equal(staffPestDetails({ mosquitoLifeStage: ['Larvae'], pesticide: undefined }, ['Mosquitoes'], 'Catch basin: mosquito larvae observed').length, 1);
  });
  it('names it, says there was none, or says nothing when it is shown elsewhere', () => {
    assert.equal(line('CocoBear Oil, 1.5 fl oz'), 'Mosquitoes: larvae · Pesticide applied: CocoBear Oil, 1.5 fl oz');
    assert.equal(line(null), 'Mosquitoes: larvae · No pesticide applied');
    assert.equal(line(undefined), 'Mosquitoes: larvae');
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
  const mosquitoes = { pests: ['Mosquitoes'], signs: [], otherActivity: '' };
  it('is for other pests without rats', () => {
    assert.equal(isOtherPestsOnly(mosquitoes), true);
    assert.equal(isOtherPestsOnly({ ...mosquitoes, pests: ['Rats', 'Mosquitoes'] }), false);
  });
  it('counts larvae or cockroaches an older phone saved only as a tag', () => {
    for (const otherActivity of ['Catch basin: mosquito larvae observed', 'Catch basin: cockroaches observed']) {
      assert.equal(isOtherPestsOnly({ pests: [], signs: [], otherActivity }), true);
      assert.equal(isOtherPestsOnly({ pests: ['Rats'], signs: [], otherActivity }), false);
    }
  });
  it('keeps cockroaches with signs of rats, and older reports with nothing recorded', () => {
    assert.equal(isOtherPestsOnly({ pests: ['Cockroaches'], signs: [], otherActivity: '' }), true);
    assert.equal(isOtherPestsOnly({ pests: ['Cockroaches'], signs: ['Droppings'], otherActivity: '' }), false);
    assert.equal(isOtherPestsOnly({ pests: [], signs: [], otherActivity: '' }), false);
  });
});

describe('readPestDetails', () => {
  it('reads a saved record, with a number sent as text', () => {
    const read = readPestDetails({ mosquitoLifeStage: ['Larvae'], mosquitoLevel: 'Low', pesticide: 'CocoBear Oil, 1.5 fl oz', cockroachLocation: null }, ['Mosquitoes'], 'old note');
    assert.deepEqual([read.mosquitoLifeStage, read.pesticide, read.cockroachLocation, read.otherPest], [['Larvae'], 'CocoBear Oil, 1.5 fl oz', '', '']);
  });
  it('is empty for records from before these questions', () => {
    assert.deepEqual(readPestDetails({}, [], ''), { ...none, pesticide: null });
  });
});
