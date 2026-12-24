/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { lastPurMark, purTask, readPurHistory } from './pesticide';

// Runs the real save against a pretend database.
type Row = Record<string, any>;
let rows: Row[];
let failOn = '';
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({ zite: { pesticideApplications: {
  findAll: async ({ filters }: { filters: { id: { in: string[] } } }) => ({ records: rows.filter(row => filters.id.in.includes(row.id)) }),
  update: async ({ id, record }: { id: string; record: Row }) => { if (id === failOn) throw new Error('down'); Object.assign(rows.find(row => row.id === id)!, record); },
} } }));
const { savePurMark } = await import('./pesticide.server');

const applied = (row: Row) => ({ product: row.product, registration: row.registrationNumber, amount: row.amount, unit: row.unit, mistake: row.enteredByMistake, purHistory: readPurHistory(row.purHistory) });
const tasks = () => rows.map(row => purTask(applied(row)).task);
const last = () => lastPurMark(rows.map(applied));
const ids = () => rows.map(row => ({ id: row.id, seen: JSON.parse(row.corrections ?? '[]').length }));
/** Each mark gets its own time. */
const save = async (undo?: string, by = 'Nader', records = ids()) => { await new Promise(done => setTimeout(done, 2)); return savePurMark({ records, undo }, by); };
const correct = (index: number, change: Row) => { const row = rows[index]!; Object.assign(row, change, { corrections: JSON.stringify([...JSON.parse(row.corrections ?? '[]'), {}]) }); };

beforeEach(() => {
  failOn = '';
  rows = ['p1', 'p2'].map(id => ({ id, product: `Product ${id}`, registrationNumber: '1-2-AA', amount: 1, unit: 'oz', enteredByMistake: false, corrections: null, purHistory: null }));
});

describe('marking pesticide as added to PUR', () => {
  it('marks every product with the name, and can be undone', async () => {
    expect(tasks()).toEqual(['add', 'add']);
    await save();
    expect(tasks()).toEqual(['none', 'none']);
    expect(last()).toEqual({ inPur: { product: 'Product p1', registration: '1-2-AA', amount: 1, unit: 'oz' }, by: 'Nader', at: expect.any(String) });
    await save(last()!.at);
    expect(tasks()).toEqual(['add', 'add']);
    expect(last()).toBeNull();
  });
  it('keeps the first name when marked twice', async () => {
    await save();
    await save(undefined, 'Someone else');
    expect(last()!.by).toBe('Nader');
  });
  it('asks for a change after a correction, and still does after an accidental mark is undone', async () => {
    await save();
    correct(0, { amount: 3 });
    expect(tasks()).toEqual(['change', 'none']);
    await save(undefined, 'Ana');
    expect(tasks()).toEqual(['none', 'none']);
    await save(last()!.at);
    expect(purTask(applied(rows[0]!))).toEqual({ task: 'change', inPur: 'Product p1 (1-2-AA), 1 oz', now: 'Product p1 (1-2-AA), 3 oz' });
    expect(last()!.by).toBe('Nader');
  });
  it('asks to remove a mistake only when PUR has it', async () => {
    correct(1, { enteredByMistake: true });
    expect(tasks()).toEqual(['add', 'none']);
    await save();
    correct(0, { enteredByMistake: true });
    correct(1, { enteredByMistake: false });
    expect(tasks()).toEqual(['remove', 'add']);
    await save();
    expect(tasks()).toEqual(['none', 'none']);
  });
  it('refuses a stale page, a missing record and an undo of someone else\'s later mark', async () => {
    const stale = ids();
    correct(1, { amount: 9 });
    await expect(save(undefined, 'Nader', stale)).rejects.toThrow('just corrected');
    expect(last()).toBeNull();
    await expect(save(undefined, 'Nader', [{ id: 'gone', seen: 0 }])).rejects.toThrow('no longer exists');
    await save();
    const first = last()!.at;
    correct(0, { amount: 5 });
    await save(undefined, 'Ana');
    await expect(save(first)).rejects.toThrow('Someone else just changed this');
  });
  it('finishes on a second try when the first stopped halfway', async () => {
    failOn = 'p2';
    await expect(save()).rejects.toThrow('down');
    expect(tasks()).toEqual(['none', 'add']);
    failOn = '';
    await save();
    expect(tasks()).toEqual(['none', 'none']);
  });
});
