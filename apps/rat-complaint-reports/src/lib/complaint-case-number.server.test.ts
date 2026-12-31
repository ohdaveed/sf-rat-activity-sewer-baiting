/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

let rows: Array<{ id: string }> = [];
let lastQuery: { query: string; params?: unknown[] } | undefined;
/** Complaint id to its saved 311 Case #. Set only by the tests that edit complaints. */
let saved: Record<string, string | null> | undefined;
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({
  zite: {
    sql: async (query: { query: string; params?: unknown[] }) => {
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

const { claim311CaseNumber, find311CaseNumberConflict, duplicate311CaseNumberMessage } = await import('./complaint-case-number.server');

beforeEach(() => {
  rows = [];
  lastQuery = undefined;
  saved = undefined;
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
  it('saves a free number and refuses one another complaint has', async () => {
    saved = { a: 'OLD', b: 'TAKEN' };
    await claim311CaseNumber('a', ' NEW ', 'OLD');
    expect(saved.a).toBe('NEW');
    await expect(claim311CaseNumber('a', 'taken', 'NEW')).rejects.toThrow('311 Case # taken is already used by another complaint.');
    expect(saved).toEqual({ a: 'NEW', b: 'TAKEN' });
  });

  it('never leaves two complaints with the number when two edits overlap', async () => {
    saved = { a: 'OLD-A', b: null };
    const results = await Promise.allSettled([claim311CaseNumber('a', '311-9', 'OLD-A'), claim311CaseNumber('b', '311-9', null)]);
    expect(Object.values(saved).filter(value => value === '311-9').length).toBeLessThan(2);
    expect(results.some(result => result.status === 'rejected')).toBe(true);
    if (results[0].status === 'rejected') expect(saved.a).toBe('OLD-A');
    if (results[1].status === 'rejected') expect(saved.b).toBeNull();
  });

  it('leaves an unchanged or blank number alone, even one that is already shared', async () => {
    saved = { a: 'Same', b: 'SAME' };
    await claim311CaseNumber('a', ' same ', 'Same');
    await claim311CaseNumber('a', '', 'Same');
    expect(lastQuery).toBeUndefined();
    expect(saved).toEqual({ a: 'Same', b: 'SAME' });
  });
});
