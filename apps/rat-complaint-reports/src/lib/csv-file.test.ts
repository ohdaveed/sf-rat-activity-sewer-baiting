import { describe, expect, it } from 'bun:test';
import { csvFileName, decodeCsv, withExcelMark } from './csv-file';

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

describe('reading an uploaded CSV', () => {
  it('reads accents from both ways Excel saves a CSV', () => {
    expect(decodeCsv(new TextEncoder().encode('José’s café'))).toBe('José’s café');
    // "CSV (Comma delimited)" on Windows: é is E9 and ’ is 92.
    expect(decodeCsv(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9, 0x92, 0x73]))).toBe('José’s');
  });
});
