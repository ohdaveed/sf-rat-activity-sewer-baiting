import { describe, expect, test } from 'bun:test';
import { complaintDay, complaintDayOrBlank, isComplaintDay } from './complaint-day';

describe('complaint dates on the server', () => {
  test('accepts a real YYYY-MM-DD day', () => {
    expect(isComplaintDay('2026-12-26')).toBe(true);
    expect(isComplaintDay('2028-02-29')).toBe(true);
    expect(complaintDay.safeParse('2026-12-26').success).toBe(true);
  });

  test('accepts the same years the date box does', () => {
    expect(isComplaintDay('1900-01-01')).toBe(true);
    expect(isComplaintDay('1989-12-26')).toBe(true);
    expect(isComplaintDay('1899-12-31')).toBe(false);
  });

  test('refuses anything that is not a real YYYY-MM-DD day', () => {
    for (const value of ['', '26-12-26', '2026-02-30', '2026-13-01', '2026-1-5', '12/26/2026', '2026-12-26T00:00:00Z', 'NaN-NaN-NaN']) {
      expect([value, complaintDay.safeParse(value).success]).toEqual([value, false]);
    }
  });

  test('keeps a blank date valid where a date is optional', () => {
    expect(complaintDayOrBlank.safeParse('').success).toBe(true);
    expect(complaintDayOrBlank.optional().safeParse(undefined).success).toBe(true);
    expect(complaintDayOrBlank.safeParse('2026-02-30').success).toBe(false);
  });
});
