/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { SaveActivityInput } from './activity.server';
import { lastPurMark, lastPurUndo, purTask, readCorrections, readPurHistory } from './pesticide';

// Runs the real save against a pretend database.
type Row = Record<string, any>;
let rows: Row[];
let catalog: Row[];
let failOn = '';
/** Runs once, between a save's check and its write: what someone else does at the same moment. */
let meanwhile: (() => void) | null = null;
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({ zite: { sql: async ({ query, params = [] }: { query: string; params?: any[] }) => ({
  rows: query.includes('"Supervisors"') ? (params[0] === 'lead@sfdph.org' ? [{ ok: 1 }] : [])
    : rows.map(row => ({ activityId: row.activityId, product: row.product, registration: row.registrationNumber, amount: row.amount, unit: row.unit, mistake: row.enteredByMistake, purHistory: row.purHistory, appliedAt: row.appliedAt })).slice(params[0], params[0] + 1_500),
}), activityAreas: { findOne: async () => ({ id: 'a1', zipCode: '94110' }) }, pesticideProducts: { findAll: async () => ({ records: structuredClone(catalog), hasMore: false }) }, pesticideApplications: {
  findOne: async ({ id }: { id: string }) => structuredClone(rows.find(row => row.id === id)),
  bulkCreate: async ({ records }: { records: Row[] }) => { rows.push(...records); return { records }; },
  findAll: async ({ filters }: { filters: { id?: { in: string[] }; applicationKey?: { in: string[] } } }) => ({ records: structuredClone(rows.filter(row => filters.id?.in.includes(row.id) || filters.applicationKey?.in.includes(row.applicationKey))) }),
  update: async ({ id, record }: { id: string; record: Row }) => { if (id === failOn) throw new Error('down'); const other = meanwhile; meanwhile = null; other?.(); Object.assign(rows.find(row => row.id === id)!, record); },
} } }));
const { activitiesByPur, correctApplication, savePesticides, savePurMark } = await import('./pesticide.server');

const applied = (row: Row) => ({ product: row.product, registration: row.registrationNumber, amount: row.amount, unit: row.unit, mistake: row.enteredByMistake, purHistory: readPurHistory(row.purHistory), appliedAt: row.appliedAt });
const tasks = () => rows.map(row => purTask(applied(row)));
const last = () => lastPurMark(rows.map(applied));
const ids = () => rows.map(row => ({ id: row.id, seen: JSON.parse(row.corrections ?? '[]').length }));
/** Each mark gets its own time. */
const save = async (undo?: string, by = 'Nader', records = ids()) => { await new Promise(done => setTimeout(done, 2)); return savePurMark({ records, undo }, by); };
const correct = (index: number, change: Row) => { const row = rows[index]!; Object.assign(row, change, { corrections: JSON.stringify([...JSON.parse(row.corrections ?? '[]'), {}]) }); };

beforeEach(() => {
  failOn = '';
  meanwhile = null;
  catalog = [];
  rows = ['p1', 'p2'].map(id => ({ id, activityId: `activity ${id}`, product: `Product ${id}`, registrationNumber: '1-2-AA', amount: 1, unit: 'oz', enteredByMistake: false, corrections: null, purHistory: null }));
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
  it('keeps who undid a mark, and shows it until someone marks again', async () => {
    const at = (await save()).at!;
    expect(lastPurUndo(rows.map(applied))).toBeNull();
    await save(at, 'Ana');
    expect(readPurHistory(rows[0]!.purHistory)).toEqual([expect.objectContaining({ by: 'Nader', at, undone: { by: 'Ana', at: expect.any(String) } })]);
    expect(lastPurUndo(rows.map(applied))!.by).toBe('Ana');
    await expect(save(at)).rejects.toThrow('Someone else just changed this');
    await save();
    expect(lastPurUndo(rows.map(applied))).toBeNull();
    expect(readPurHistory(rows[0]!.purHistory)).toHaveLength(2);
  });
  it('lists activities with anything still to add', async () => {
    correct(1, { enteredByMistake: true });
    expect((await activitiesByPur()).toDo).toEqual(['activity p1']);
    await save();
    // The one entered by mistake never went in PUR, so it isn't counted as entered.
    expect(await activitiesByPur()).toEqual({ toDo: [], blocked: [], entered: ['activity p1'] });
    await save(last()!.at);
    expect((await activitiesByPur()).toDo).toEqual(['activity p1']);
  });
  it('leaves out a product with no EPA registration number until someone adds it', async () => {
    correct(1, { registrationNumber: '' });
    expect(tasks()).toEqual(['add', 'blocked']);
    expect(await save()).toMatchObject({ saved: ['p1'], incomplete: false });
    expect(tasks()).toEqual(['none', 'blocked']);
    expect(await activitiesByPur()).toEqual({ toDo: [], blocked: ['activity p2'], entered: ['activity p1'] });
    await expect(save(undefined, 'Nader', ids().slice(1))).rejects.toThrow('Add the EPA registration number first');
    correct(1, { registrationNumber: '8329-93-AA' });
    expect(await save()).toMatchObject({ saved: ['p2'] });
  });
  it('says which records saved when one fails partway, so Undo takes back exactly those', async () => {
    failOn = 'p2';
    const first = await save();
    expect(first).toEqual({ at: expect.any(String), saved: ['p1'], incomplete: true });
    expect(tasks()).toEqual(['none', 'add']);
    await save(first.at!, 'Nader', ids().filter(item => first.saved.includes(item.id)));
    expect(tasks()).toEqual(['add', 'add']);
  });
  it('fails outright when nothing saved', async () => {
    failOn = 'p1';
    await expect(save()).rejects.toThrow('down');
    expect(tasks()).toEqual(['add', 'add']);
  });
  it('keeps the first name when marked twice', async () => {
    await save();
    expect(await save(undefined, 'Someone else')).toEqual({ at: null, saved: [], incomplete: false });
    expect(last()!.by).toBe('Nader');
  });
  it('is never asked for a mistake', async () => {
    correct(1, { enteredByMistake: true });
    expect(tasks()).toEqual(['add', 'none']);
    expect(await save()).toMatchObject({ saved: ['p1'] });
  });
  it('stays in PUR when it was changed after an older mark, before changes were locked', async () => {
    await save();
    correct(0, { amount: 3 });
    correct(1, { enteredByMistake: true });
    expect(tasks()).toEqual(['none', 'none']);
    expect((await activitiesByPur()).entered).toEqual(['activity p1', 'activity p2']);
  });
  it('refuses a stale page, a missing record and an undo of someone else\'s later mark', async () => {
    const stale = ids();
    correct(1, { amount: 9 });
    await expect(save(undefined, 'Nader', stale)).rejects.toThrow('just corrected');
    expect(last()).toBeNull();
    await expect(save(undefined, 'Nader', [{ id: 'gone', seen: 0 }])).rejects.toThrow('no longer exists');
    await save();
    const first = last()!.at;
    await save(first);
    await save(undefined, 'Ana');
    await expect(save(first)).rejects.toThrow('Someone else just changed this');
  });
  it('finishes on a second try when the first stopped halfway', async () => {
    failOn = 'p2';
    expect(await save()).toMatchObject({ saved: ['p1'], incomplete: true });
    expect(tasks()).toEqual(['none', 'add']);
    failOn = '';
    await save();
    expect(tasks()).toEqual(['none', 'none']);
  });
});

describe('correcting a pesticide after it is logged', () => {
  const tech = { id: 'u1', email: 'tech@sfdph.org', name: 'Tech' };
  const lead = { id: 'u3', email: 'lead@sfdph.org', name: 'Lead' };
  const old = '2026-12-01T18:00:00.000Z';
  const fixed = '2026-11-30T17:15:00.000Z';
  const change = (appliedAt: string | undefined, user = lead, seen = 0) => correctApplication({ id: 'p1', seen, appliedAt, code: 'Wrong date or time', note: '' }, user);
  beforeEach(() => { for (const row of rows) Object.assign(row, { appliedAt: old, appliedBy: ['u1'] }); });

  it('changes only the time, and keeps the old one', async () => {
    await change(fixed);
    expect(rows[0]).toMatchObject({ appliedAt: fixed, product: 'Product p1', amount: 1, enteredByMistake: false });
    expect(readCorrections(rows[0]!.corrections)).toEqual([expect.objectContaining({
      was: 'Product p1 (1-2-AA), 1 oz, applied Dec 1, 2026, 10:00 AM', now: 'Product p1 (1-2-AA), 1 oz, applied Nov 30, 2026, 9:15 AM', reason: 'Wrong date or time', by: 'Lead',
    })]);
  });
  it('refuses a missing or future time, and no change', async () => {
    await expect(change(undefined)).rejects.toThrow('Enter when it was applied.');
    await expect(change(new Date(Date.now() + 3_600_000).toISOString())).rejects.toThrow('future');
    await expect(change('2026-12-01T18:00:30.000Z')).rejects.toThrow('Nothing was changed.');
  });
  it('refuses the technician who logged it', async () => {
    await expect(change(fixed, tech)).rejects.toThrow('Only a supervisor');
    expect(rows[0]).toMatchObject({ appliedAt: old, corrections: null });
  });
  it('refuses a supervisor too while it is in PUR, until the mark is undone', async () => {
    const at = (await save()).at!;
    await expect(change(fixed)).rejects.toThrow('Undo the PUR mark first');
    expect(rows[0]!.appliedAt).toBe(old);
    await save(at);
    await change(fixed);
    expect(rows[0]!.appliedAt).toBe(fixed);
    expect(tasks()).toEqual(['add', 'add']);
  });
  it('puts the old values back when someone marks it in PUR at the same moment', async () => {
    const before = structuredClone(rows[0]);
    const mark = JSON.stringify([{ inPur: { product: 'Product p1', registration: '1-2-AA', amount: 1, unit: 'oz' }, by: 'Ana', at: '2026-12-02T00:00:00.000Z' }]);
    meanwhile = () => { rows[0]!.purHistory = mark; };
    await expect(correctApplication({ id: 'p1', seen: 0, applied: { product: 'Product p1', registration: '1-2-AA', amount: 2, unit: 'oz' }, code: 'Wrong amount', note: '' }, lead)).rejects.toThrow('your change wasn’t saved');
    expect(rows[0]).toEqual({ ...before, purHistory: mark });
  });
  it('takes a PUR mark off again when someone corrects the record at the same moment', async () => {
    meanwhile = () => correct(0, { amount: 2 });
    expect(await save()).toMatchObject({ saved: ['p2'], incomplete: true });
    expect(tasks()).toEqual(['add', 'none']);
    meanwhile = () => correct(0, { amount: 3 });
    await expect(save(undefined, 'Nader', ids().slice(0, 1))).rejects.toThrow('just corrected');
    expect(tasks()[0]).toBe('add');
  });
  it('still corrects the product, and leaves the time alone', async () => {
    await correctApplication({ id: 'p1', seen: 0, applied: { product: 'Product p1', registration: '1-2-AA', amount: 2, unit: 'oz' }, code: 'Wrong amount', note: '' }, lead);
    expect(rows[0]).toMatchObject({ amount: 2, appliedAt: old });
    await correctApplication({ id: 'p1', seen: 1, applied: null, code: 'Duplicate entry', note: '' }, lead);
    expect(rows[0]).toMatchObject({ amount: 2, enteredByMistake: true });
  });
});

describe('reading and saving pesticide records', () => {
  it('links an exact catalog match and leaves an already saved application alone on retry', async () => {
    catalog = [{ id: 'catalog1', productName: 'FourStar Briquet', recordedRegistrationNumber: '83362-3-AA', recordedUnit: 'Briquets', productCategory: 'Larvicide', catalogStatus: 'Needs verification' }];
    const used = [{ product: 'FourStar Briquet', registration: '83362-3-AA', amount: 1, unit: 'Briquets' }];
    const input = { submissionKey: 'catalog-test', location: '1 Main St' } as SaveActivityInput;
    expect(await savePesticides('a1', used, input, '2026-12-01T18:00:00.000Z', 'u1')).toBe(1);
    expect(rows[2]).toMatchObject({ product: 'FourStar Briquet', registrationNumber: '83362-3-AA', amount: 1, productRecord: ['catalog1'] });
    expect(await savePesticides('a1', used, input, '2026-12-01T18:00:00.000Z', 'u1')).toBe(0);
    expect(rows).toHaveLength(3);
  });
  it('opens a record whose history can no longer be read, and never writes over what it said', async () => {
    Object.assign(rows[0]!, { corrections: '[{"was":"1 oz', purHistory: '[{"inPur":', appliedBy: ['u1'], appliedAt: '2026-12-01T18:00:00.000Z' });
    expect(readCorrections(rows[0]!.corrections)).toHaveLength(1);
    expect((await activitiesByPur()).toDo).toEqual(['activity p1', 'activity p2']);
    await correctApplication({ id: 'p1', seen: 1, applied: { product: 'Product p1', registration: '1-2-AA', amount: 2, unit: 'oz' }, code: 'Wrong amount', note: '' }, { id: 'u3', email: 'lead@sfdph.org' });
    expect(readCorrections(rows[0]!.corrections)).toHaveLength(2);
    expect(rows[0]!.corrections).toContain('1 oz');
    await save(undefined, 'Nader', [{ id: 'p1', seen: 2 }]);
    expect(rows[0]!.purHistory).toContain('inPur\\":');
    expect(tasks()[0]).toBe('none');
  });
  it('checks every record for PUR, a page at a time', async () => {
    rows = Array.from({ length: 3_200 }, (_, index) => ({ ...rows[0], id: `p${index}`, activityId: `activity ${index}` }));
    expect((await activitiesByPur()).toDo).toHaveLength(3_200);
  });
  it("uses the activity's ZIP when the phone sent none, as the state report needs one", async () => {
    const used = [{ product: 'FourStar Briquet', registration: '83362-3-AA', amount: 1, unit: 'Briquets' }];
    const input = { submissionKey: 'key', location: '1 Main St' } as SaveActivityInput;
    await savePesticides('a1', used, input, '2026-12-01T18:00:00.000Z', 'u1');
    await savePesticides('a1', used, { ...input, submissionKey: 'key-explicit-zip', zipCode: '94103' }, '2026-12-01T18:00:00.000Z', 'u1');
    expect(rows.slice(2).map(row => row.zipCode)).toEqual(['94110', '94103']);
  });
});

it('takes back a mark made on several reports at once', async () => {
  const at = (await save()).at!;
  expect((await activitiesByPur()).entered).toEqual(['activity p1', 'activity p2']);
  await save(at);
  expect(await activitiesByPur()).toEqual({ toDo: ['activity p1', 'activity p2'], blocked: [], entered: [] });
});
