/// <reference types="bun-types/test" />
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { formatDay } from './dates';

describe('formatDay', () => {
  afterEach(() => { setSystemTime(); });
  it('leaves out the year only while it is that year in San Francisco', () => {
    // New Year's Eve, 6 PM in San Francisco. It is already 2027 in UTC.
    setSystemTime(new Date('2027-01-01T02:00:00Z'));
    expect([formatDay('2026-12-17'), formatDay('2027-01-02')]).toEqual(['Dec 17', 'Jan 2, 2027']);
    setSystemTime(new Date('2027-01-01T09:00:00Z'));
    expect([formatDay('2026-12-17'), formatDay('2027-01-02')]).toEqual(['Dec 17, 2026', 'Jan 2']);
  });
});
