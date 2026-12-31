/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

let down = false;
let rows: Array<{ id: string }> = [];
let lastQuery: { query: string; params?: unknown[] } | undefined;
/** Complaint id to its saved 311 Case #. Set only by the tests that edit complaints. */
let saved: Record<string, string | null> | undefined;
mock.module('zitejs/db', () => ({
  zite: {
    sql: async (query: { query: string; params?: unknown[] }) => {
      if (down) throw new Error('down');
      lastQuery = query;
      if (!saved) return { rows };
      const [number, except] = query.params as [string, string | null];
      return { rows: Object.entries(saved).filter(([id, value]) => id !== except && value?.trim().toUpperCase() === number.toUpperCase()).map(([id]) => ({ id })) };
    },
    complaints: {
      update: async ({ id, record }: { id: string; record: { _311CaseNumber: string | null } }) => { saved![id] = record._311CaseNumber; },
    },
  },
}));

const { find311CaseNumberConflict, is311CaseNumberChange, keep311CaseNumber, duplicate311CaseNumberMessage } = await import('./complaint-case-number.server');

beforeEach(() => {
  rows = [];
  lastQuery = undefined;
  saved = undefined;
  down = false;
});

describe('311 Case # duplicate checks', () => {
  it('allows blank values without querying the database', async () => {
    expect(await find311CaseNumberConflict('   ')).toBeUndefined();
    expect(lastQuery).toBeUndefined();
  });

  it('checks a trimmed number without case sensitivity and can exclude the complaint being edited', async () => {
    rows = [{ id: 'c-existing' }];
    expect(await find311CaseNumberConflict('  Ab-123  ', 'c-editing')).toBe('c-existing');
    expect(lastQuery?.params).toEqual(['Ab-123', 'c-editing']);
    expect(lastQuery?.query).toContain('UPPER(TRIM(COALESCE("_311CaseNumber", \'\'))) = UPPER($1)');
  });

  it('uses a clear duplicate message', () => {
    expect(duplicate311CaseNumberMessage('  Ab-123 ')).toBe('311 Case # Ab-123 is already used by another complaint.');
  });
});

describe('editing a 311 Case #', () => {
  it('checks only a new number, so an unchanged or blank one never blocks other changes', () => {
    expect(is311CaseNumberChange('NEW', 'OLD')).toBe(true);
    expect(is311CaseNumberChange('NEW', null)).toBe(true);
    expect(is311CaseNumberChange(' same ', 'SAME')).toBe(false);
    expect(is311CaseNumberChange('  ', 'OLD')).toBe(false);
  });

  it('keeps a number no other complaint has', async () => {
    saved = { a: 'NEW', b: 'OTHER' };
    expect(await keep311CaseNumber('a', 'NEW', 'OLD')).toBe(true);
    expect(saved.a).toBe('NEW');
  });

  it('never leaves two complaints with the number when two edits overlap', async () => {
    saved = { a: '311-9', b: '311-9' };
    const kept = await Promise.all([keep311CaseNumber('a', '311-9', 'OLD-A'), keep311CaseNumber('b', '311-9', null)]);
    expect(kept).toContain(false);
    expect(Object.values(saved).filter(value => value === '311-9').length).toBeLessThan(2);
    if (!kept[0]) expect(saved.a).toBe('OLD-A');
    if (!kept[1]) expect(saved.b).toBeNull();
  });

  it('goes blank when another complaint took the earlier number meanwhile', async () => {
    saved = { a: '311-200', b: '311-100', c: '311-200' };
    expect(await keep311CaseNumber('a', '311-200', '311-100')).toBe(false);
    expect(saved).toEqual({ a: null, b: '311-100', c: '311-200' });
  });

  it('does not report a saved edit as failed when the second check cannot run', async () => {
    saved = { a: 'NEW' };
    down = true;
    expect(await keep311CaseNumber('a', 'NEW', 'OLD')).toBe(true);
    expect(saved.a).toBe('NEW');
  });
});
