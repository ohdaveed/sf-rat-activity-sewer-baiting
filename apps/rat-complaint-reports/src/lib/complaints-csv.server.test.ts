/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { NormalizedComplaintImportRow } from './complaints-csv.types';

// Runs the real complaint import against a pretend database. Nothing leaves this file.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let failing = '';

const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  const fail = (step: string) => { if (failing === `${name}.${step}`) throw new Error('database is busy'); };
  const add = (record: Row) => { const made = { id: `${name}-${rows().length + 1}`, ...record }; rows().push(made); return made; };
  return {
    create: async ({ record }: { record: Row }) => { fail('create'); return add(record); },
    // Saves the first record before it fails, the way a real write can stop part way.
    bulkCreate: async ({ records }: { records: Row[] }) => { const first = add(records[0]!); fail('bulkCreate'); return { records: [first, ...records.slice(1).map(add)] }; },
    findAll: async ({ filters }: { filters?: { complaint?: string } } = {}) => ({ records: rows().filter(row => !filters?.complaint || (row.complaint as string[]).includes(filters.complaint)) }),
    delete: async ({ id }: { id: string }) => { fail('delete'); tables[name] = rows().filter(row => row.id !== id); },
    update: async ({ id, record }: { id: string; record: Row }) => { fail('update'); return Object.assign(rows().find(row => row.id === id) ?? {}, record); },
  };
};
const zite = new Proxy({} as Row, {
  get: (_, name: string) => {
    if (name === 'auth') return { findAllUsers: async () => ({ records: [{ id: 'u1', name: 'Tech' }] }) };
    if (name !== 'sql') return table(name);
    return async ({ query, params = [] }: { query: string; params?: unknown[] }) => ({
      rows: query.includes('FROM "SewerBaitingRequests"') ? (tables.sewerBaitingRequests ?? [])
        : query.includes('FROM "Complaints"') ? (tables.complaints ?? []).filter(row => row.complaintId === params[0]) : [],
    });
  },
});
mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
const { importComplaintsBatchServer, saveInitialNotes } = await import('./complaints-csv.server');

const user = { id: 'u1', email: 'tech@sfdph.org' };
const row = {
  rowNumber: 2, complaintId: '9-1', caseNumber: '', locationId: '', dateReceived: '2026-12-20', dateAssigned: '', dateClosed: '', status: 'Open', locationType: 'Residential',
  complaintType: 'Animals and Pests / Rats', isRodentRelated: true, rawComplaintType: '', methodReceived: '311', address: '1 Main St', crossStreet: '', isIntersection: false, unitNumber: '',
  zipCode: '', blockLot: '', latitude: null, longitude: null, assignedInspectorId: 'u1', assignedInspectorLabel: '', facilityName: '', facilityOwnership: '', facilityContactName: '',
  facilityContactPhone: '', facilityContactEmail: '', complaintDetails: '', notes: [{ noteDate: '2026-12-20', note: 'Burrows seen' }, { noteDate: '2026-12-21', note: 'Called back' }],
} as NormalizedComplaintImportRow;

beforeEach(() => { tables = {}; failing = ''; });

describe('importing complaints from a CSV', () => {
  it('saves the complaint with all its notes, and skips it the second time', async () => {
    expect(await importComplaintsBatchServer(user, [row])).toMatchObject({ notesCreated: 2, failed: [], warnings: [] });
    expect(await importComplaintsBatchServer(user, [row])).toMatchObject({ created: [], skippedDuplicates: ['9-1'] });
    expect(tables.complaintNotes).toHaveLength(2);
  });

  it('takes the complaint back when its notes fail, so the same row can be imported again', async () => {
    failing = 'complaintNotes.bulkCreate';
    const first = await importComplaintsBatchServer(user, [row]);
    expect(first).toMatchObject({ created: [], notesCreated: 0 });
    expect(first.failed[0]?.error).toBe('Not saved (database is busy). Import this row again.');
    expect([tables.complaints, tables.complaintNotes]).toEqual([[], []]);

    failing = '';
    expect(await importComplaintsBatchServer(user, [row])).toMatchObject({ notesCreated: 2, skippedDuplicates: [], failed: [] });
    expect(tables.complaintNotes).toHaveLength(2);
  });

  it('keeps the complaint, still maps it, and says so when a baiting request could not be linked', async () => {
    tables.sewerBaitingRequests = [{ id: 'r1' }];
    failing = 'sewerBaitingRequests.update';
    const result = await importComplaintsBatchServer(user, [row]);
    expect(result.created).toMatchObject([{ complaintId: '9-1', needsGeocode: true }]);
    expect(result.warnings[0]?.error).toContain('may not be linked');
    expect(result.failed).toEqual([]);
  });
});

describe('saving the notes of a complaint made from a PDF', () => {
  const notes = [{ noteDate: '2026-12-20', note: 'Burrows seen', author: ['u1'] }, { noteDate: '2026-12-21', note: 'Called back', author: ['u1'] }];
  beforeEach(() => { tables = { complaints: [{ id: 'c1', complaintId: '9-1' }] }; });

  it('saves every note on the complaint', async () => {
    await saveInitialNotes('c1', notes);
    expect(tables.complaintNotes).toMatchObject(notes.map(note => ({ ...note, complaint: ['c1'], noteType: 'Field Note' })));
  });

  it('takes the complaint back and says so when a note fails', async () => {
    failing = 'complaintNotes.bulkCreate';
    await expect(saveInitialNotes('c1', notes)).rejects.toThrow('This complaint was not saved, because its notes could not be saved. Try again.');
    expect([tables.complaints, tables.complaintNotes]).toEqual([[], []]);
  });

  it('says the complaint stayed when it could not be taken back', async () => {
    failing = 'complaintNotes.bulkCreate';
    const remove = saveInitialNotes('c1', notes);
    failing = 'complaints.delete';
    // bulkCreate has already failed by the time the delete runs.
    await expect(remove).rejects.toThrow('The complaint is saved, but some of its notes may be missing.');
    expect(tables.complaints).toHaveLength(1);
  });
});
