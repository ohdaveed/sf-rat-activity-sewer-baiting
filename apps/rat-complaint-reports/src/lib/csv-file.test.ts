import { describe, expect, it } from 'bun:test';
import { csvFileName, withExcelMark } from './csv-file';

describe('spreadsheet downloads', () => {
  it('dates the file by the day in San Francisco, not UTC', () => {
    expect(csvFileName('pestec-awaiting', new Date('2026-12-25T01:30:00Z'))).toBe('pestec-awaiting-2026-12-24.csv');
    expect(csvFileName('pestec-awaiting', new Date('2026-12-25T08:30:00Z'))).toBe('pestec-awaiting-2026-12-25.csv');
  });
  it('adds the mark Excel needs, once', () => {
    expect(withExcelMark('a,b')).toBe('\uFEFFa,b');
    expect(withExcelMark('\uFEFFa,b')).toBe('\uFEFFa,b');
  });
});
