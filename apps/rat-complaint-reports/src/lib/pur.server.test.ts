/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { purStatus, type PurRecord } from './pesticide';

// Runs the real save against a pretend database.
type Row = Record<string, any>;
let rows: Row[];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({ zite: { pesticideApplications: {
  findAll: async ({ filters }: { filters: { id: { in: string[] } } }) => ({ records: rows.filter(row => filters.id.in.includes(row.id)) }),
  update: async ({ id, record }: { id: string; record: Row }) => Object.assign(rows.find(row => row.id === id)!, record),
} } }));
const { setAddedToPur } = await import('./pesticide.server');

const correction = (at: string) => ({ was: '1', now: '2', reason: 'Typo', by: 'Ana', at });
const LATER = '2099-01-01T00:00:00.000Z';
const correct = (row: Row, at = LATER) => { row.corrections = JSON.stringify([correction(at)]); };
const mark = (added = true, by = 'Nader', seen = 0) => setAddedToPur({ records: rows.map(row => ({ id: row.id, seen })), added }, by);
const marks = () => rows.map(row => row.purAddedBy);

beforeEach(() => { rows = ['p1', 'p2'].map(id => ({ id, enteredByMistake: false, corrections: null, purAddedAt: null, purAddedBy: null })); });

describe('marking pesticide as added to PUR', () => {
  it('marks every product with the name and time, and can be undone', async () => {
    await mark();
    expect(marks()).toEqual(['Nader', 'Nader']);
    expect(Number.isFinite(Date.parse(rows[0]!.purAddedAt))).toBe(true);
    await mark(false);
    expect(rows[0]).toMatchObject({ purAddedAt: null, purAddedBy: null });
  });
  it('keeps the first name when two people mark it, and skips mistakes', async () => {
    rows[1]!.enteredByMistake = true;
    await mark();
    await mark(true, 'Someone else');
    expect(marks()).toEqual(['Nader', null]);
  });
  it('refuses when a record was corrected after the page loaded, or is gone', async () => {
    correct(rows[1]!);
    await expect(mark()).rejects.toThrow('just corrected');
    expect(marks()).toEqual([null, null]);
    await expect(setAddedToPur({ records: [{ id: 'gone', seen: 0 }], added: true }, 'Nader')).rejects.toThrow('no longer exists');
  });
  it('marks again after a correction', async () => {
    rows.length = 1;
    await mark();
    correct(rows[0]!, new Date(Date.parse(rows[0]!.purAddedAt) + 1).toISOString());
    await new Promise(done => setTimeout(done, 5));
    await mark(true, 'Ana', 1);
    expect(marks()).toEqual(['Ana']);
  });
});

describe('where a report stands with PUR', () => {
  const record = (change: Partial<PurRecord> = {}): PurRecord => ({ id: 'p', mistake: false, corrections: [], purAddedAt: '', purAddedBy: '', ...change });
  const added = { purAddedAt: '2026-12-20T18:00:00.000Z', purAddedBy: 'Nader' };
  const state = (...items: PurRecord[]) => purStatus(items)?.state ?? null;
  it('has nothing to add without pesticide, or with only a mistake', () => {
    expect(state()).toBeNull();
    expect(state(record({ mistake: true }))).toBeNull();
  });
  it('is due until every product is added', () => {
    expect(state(record())).toBe('due');
    expect(state(record(added), record())).toBe('due');
    expect(purStatus([record(added), record({ mistake: true })])).toEqual({ state: 'added', at: added.purAddedAt, by: 'Nader' });
  });
  it('asks for an update only when the correction came after', () => {
    expect(state(record({ ...added, corrections: [correction('2026-12-19T18:00:00.000Z')] }))).toBe('added');
    expect(state(record({ ...added, corrections: [correction('2026-12-21T18:00:00.000Z')] }))).toBe('corrected');
    expect(state(record({ ...added, mistake: true, corrections: [correction('2026-12-21T18:00:00.000Z')] }))).toBe('corrected');
  });
});
