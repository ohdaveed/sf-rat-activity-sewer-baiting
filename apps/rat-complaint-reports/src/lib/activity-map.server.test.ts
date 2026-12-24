import { describe, expect, it, mock } from 'bun:test';

mock.module('zitejs/db', () => ({ zite: {} }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error {} }));
const { stringList } = await import('./activity-map.server');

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
