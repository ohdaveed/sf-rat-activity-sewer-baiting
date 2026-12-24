import { describe, expect, it, mock } from 'bun:test';

mock.module('zitejs/db', () => ({ zite: {} }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error {} }));
const { failureStatusOf, stringList } = await import('./activity-map.server');

describe('stringList', () => {
  it('reads arrays, JSON arrays and plain text', () => {
    expect(stringList(['Droppings', ''])).toEqual(['Droppings']);
    expect(stringList('["Droppings","Burrows"]')).toEqual(['Droppings', 'Burrows']);
    expect(stringList('Droppings')).toEqual(['Droppings']);
    expect(stringList('')).toEqual([]);
    expect(stringList(null)).toEqual([]);
  });

  it('keeps plain text that also parses as JSON', () => {
    expect(stringList('5')).toEqual(['5']);
    expect(stringList('true')).toEqual(['true']);
    expect(stringList('"Droppings"')).toEqual(['Droppings']);
  });
});

describe('failureStatusOf', () => {
  const row = (over = {}) => failureStatusOf({ failureStatus: null, standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], otherActivity: '', ...over });

  it('waits for a notice when larvae or pupae are in a catch basin', () => {
    expect(row()).toBe('Waiting');
    expect(row({ mosquitoLifeStage: '["Pupae"]' })).toBe('Waiting');
    expect(row({ mosquitoLifeStage: null, standingWaterSource: '', otherActivity: 'Catch basin: mosquito larvae observed' })).toBe('Waiting');
    expect(row({ failureStatus: 'Sent' })).toBe('Sent');
  });

  it('is empty when Pestec has nothing to be told', () => {
    expect(row({ mosquitoLifeStage: ['Adults'] })).toBe('');
    expect(row({ standingWaterSource: 'Bucket' })).toBe('');
    expect(row({ mosquitoLifeStage: null })).toBe('');
  });
});
