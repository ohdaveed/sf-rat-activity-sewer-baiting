/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { maybeNum, stringList, text } from './row-values';

describe('values read from database rows', () => {
  it('tells an empty number from zero', () => {
    expect([0, '2.5', '', null, 'x'].map(maybeNum)).toEqual([0, 2.5, null, null, null]);
  });
  it('writes a date the same way every time', () => {
    expect(text(new Date('2026-12-28T08:00:00Z'))).toBe('2026-12-28T08:00:00.000Z');
    expect(text(undefined)).toBe('');
  });
});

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
