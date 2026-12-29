import { describe, expect, test } from 'bun:test';
import { format } from 'date-fns';
import { DATE_TEXT_ERROR, parseDateText } from './date-picker';

const day = (text: string) => {
  const date = parseDateText(text);
  return date ? format(date, 'yyyy-MM-dd') : undefined;
};

describe('parseDateText', () => {
  test('reads a two-digit year as this century', () => {
    expect(day('12/26/26')).toBe('2026-12-26');
    expect(day('1/5/26')).toBe('2026-01-05');
  });

  test('reads the other ways of typing a date', () => {
    expect(day('12/26/2026')).toBe('2026-12-26');
    expect(day('2026-12-26')).toBe('2026-12-26');
    expect(day('Dec 26, 2026')).toBe('2026-12-26');
    expect(day('December 26, 2026')).toBe('2026-12-26');
  });

  test('does not guess a year or a day', () => {
    for (const text of ['', '12/26', 'Dec 26', '12/26/2', '12/26/202', 'Dec 26, 26', '26-12-26', '2/30/26']) {
      expect([text, day(text)]).toEqual([text, undefined]);
    }
  });

  test('says how to type a date', () => {
    expect(DATE_TEXT_ERROR).toBe('Enter a date like 12/26/2026.');
  });
});
