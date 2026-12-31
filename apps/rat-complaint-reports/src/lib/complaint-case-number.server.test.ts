/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

let rows: Array<{ id: string }> = [];
let lastQuery: { query: string; params?: unknown[] } | undefined;
mock.module('zitejs/db', () => ({
  zite: {
    sql: async (query: { query: string; params?: unknown[] }) => {
      lastQuery = query;
      return { rows };
    },
  },
}));

const { find311CaseNumberConflict, duplicate311CaseNumberMessage } = await import('./complaint-case-number.server');

beforeEach(() => {
  rows = [];
  lastQuery = undefined;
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
