import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { correctMosquito, mosquitoFormProblem, splitSpot, splitWater, toMosquitoAnswers, toMosquitoForm, type MosquitoAnswers } from './mosquito-correction';

const saved: MosquitoAnswers = { observedAt: '2026-12-20T18:30:42.000Z', standingWater: 'Yes', waterSource: 'Catch basin, Other: birdbath, by the gate', lifeStages: ['Adults'], level: 'Low', exactSpot: 'NW corner, by the bus stop' };
const form = toMosquitoForm(saved, 'Yes', 'Low');
const by = { name: 'Test Technician', at: '2026-12-23T20:00:00.000Z' };
const NOW = Date.parse('2026-12-23T20:00:00Z');

describe('correcting a mosquito report', () => {
  it('opens with the saved answers and saves them back unchanged', () => {
    assert.deepEqual(toMosquitoAnswers(form), saved);
    assert.deepEqual(splitWater('Catch basin, Tire'), { waterSources: ['Catch basin', 'Tire'], waterOther: '' });
    assert.deepEqual(splitWater('old bathtub'), { waterSources: ['Other'], waterOther: 'old bathtub' });
    assert.deepEqual(splitWater(''), { waterSources: [], waterOther: '' });
    assert.deepEqual(splitSpot('nw corner, SE corner, steps'), { sides: ['NW corner', 'SE corner'], spotNote: 'steps' });
  });
  it('records only what changed', () => {
    const history = correctMosquito(saved, { ...saved, lifeStages: ['Larvae', 'Adults'] }, [], by);
    assert.deepEqual(history, [{ was: 'Life stage: Adults', now: 'Life stage: Larvae, Adults', by: 'Test Technician', at: by.at }]);
    assert.equal(correctMosquito(saved, { ...saved, exactSpot: '' }, history!, by)?.length, 2);
    assert.equal(correctMosquito(saved, { ...saved, exactSpot: '' }, [], by)?.[0]?.now, 'Where exactly: not recorded');
  });
  it('sees no change when only the seconds are missing', () => {
    assert.equal(correctMosquito(saved, { ...saved, observedAt: '2026-12-20T18:30:00.000Z' }, [], by), null);
    assert.ok(correctMosquito(saved, { ...saved, observedAt: '2026-12-20T18:31:00.000Z' }, [], by));
  });
  it('asks for what Log activity asks for', () => {
    assert.equal(mosquitoFormProblem(form, NOW), '');
    assert.equal(mosquitoFormProblem({ ...form, observedAt: '' }, NOW), 'Enter when the mosquitoes were seen.');
    assert.match(mosquitoFormProblem({ ...form, observedAt: '2026-12-24T00:00:00Z' }, NOW), /future/);
    assert.equal(mosquitoFormProblem({ ...form, lifeStages: [] }, NOW), 'Choose the mosquito life stage.');
    assert.equal(mosquitoFormProblem({ ...form, waterOther: ' ' }, NOW), 'Describe where the water is.');
    const noSpot = { ...form, sides: [], spotNote: '' };
    assert.equal(mosquitoFormProblem(noSpot, NOW), '');
    assert.match(mosquitoFormProblem({ ...noSpot, lifeStages: ['Larvae'] }, NOW), /corner/);
  });
  it('drops the water source when there is no standing water', () => {
    assert.equal(toMosquitoAnswers({ ...form, standingWater: 'No' }).waterSource, '');
  });
});

describe('saving water sources', () => {
  it('keeps every source when Other comes first', () => {
    const answers = toMosquitoAnswers({ ...form, waterSources: ['Other', 'Catch basin'], waterOther: 'birdbath' });
    assert.deepEqual(splitWater(answers.waterSource), { waterSources: ['Catch basin', 'Other'], waterOther: 'birdbath' });
  });
});
