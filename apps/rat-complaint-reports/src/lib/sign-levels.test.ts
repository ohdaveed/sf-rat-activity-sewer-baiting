import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { highestSignLevel, parseSignLevels, resolveSignLevels, signLabels, signsMissingLevel } from './sign-levels';

describe('parseSignLevels', () => {
  it('reads stored JSON and drops unknown levels', () => {
    assert.deepEqual(parseSignLevels('{"Droppings":"High","Burrows":"Extreme"}'), { Droppings: 'High' });
  });
  it('returns an empty list for missing or broken values', () => {
    for (const raw of [undefined, null, '', '{bad', '[]', '"High"', 3]) assert.deepEqual(parseSignLevels(raw), {});
  });
});

describe('sign list', () => {
  it('uses the highest level, whatever the order', () => {
    assert.equal(highestSignLevel(['Droppings', 'Burrows'], { Droppings: 'High', Burrows: 'Low' }), 'High');
    assert.equal(highestSignLevel(['Burrows', 'Gnawing'], { Burrows: 'Low', Gnawing: 'Moderate' }), 'Moderate');
    assert.equal(highestSignLevel(['Burrows'], {}), null);
  });
  it('ignores levels left over from a removed sign', () => {
    assert.equal(highestSignLevel(['Burrows'], { Droppings: 'High', Burrows: 'Low' }), 'Low');
  });
  it('names the signs that still need a level', () => {
    assert.deepEqual(signsMissingLevel(['Droppings', 'Burrows'], { Droppings: 'Low' }), ['Burrows']);
  });
  it('labels each sign, and leaves older signs plain', () => {
    assert.deepEqual(signLabels(['Droppings', 'Burrows'], { Droppings: 'High' }), ['Droppings (High)', 'Burrows']);
  });
});

describe('resolveSignLevels', () => {
  it('works out the overall level instead of trusting the one sent', () => {
    assert.deepEqual(
      resolveSignLevels({ signs: ['Burrows'], signLevels: { Burrows: 'Low', Gnawing: 'High' }, activityLevel: 'High' }),
      { activityLevel: 'Low', signLevels: '{"Burrows":"Low"}', missing: [] },
    );
  });
  it('reports signs with no level', () => {
    assert.deepEqual(resolveSignLevels({ signs: ['Burrows'], signLevels: {}, activityLevel: 'High' }).missing, ['Burrows']);
  });
  it('accepts a report queued before signs had levels', () => {
    assert.deepEqual(resolveSignLevels({ signs: ['Burrows'], activityLevel: 'High' }), { activityLevel: 'High', signLevels: null, missing: [] });
  });
  it('keeps the overall level when there are pests but no signs', () => {
    assert.deepEqual(resolveSignLevels({ signs: [], signLevels: {}, activityLevel: 'Moderate' }), { activityLevel: 'Moderate', signLevels: null, missing: [] });
  });
});
