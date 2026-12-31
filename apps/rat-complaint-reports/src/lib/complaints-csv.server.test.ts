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
    findAll: async ({ filters }: { filters?: { complaint?: string; id?: { in?: string[] } } } = {}) => ({
      records: rows().filter(row =>
        (!filters?.complaint || (row.complaint as string[]).includes(filters.complaint))
        && (!filters?.id?.in || filters.id.in.includes(String(row.id))),
      ),
    }),
    delete: async ({ id }: { id: string }) => { fail('delete'); tables[name] = rows().filter(row => row.id !== id); },
    update: async ({ id, record }: { id: string; record: Row }) => { fail('update'); return Object.assign(rows().find(row => row.id === id) ?? {}, record); },
  };
};
const zite = new Proxy({} as Row, {
  get: (_, name: string) => {
    if (name === 'auth') return { findAllUsers: async () => ({ records: [{ id: 'u1', name: 'Tech' }] }) };
    if (name !== 'sql') return table(name);
    return async ({ query, params = [] }: { query: string; params?: unknown[] }) => ({
      rows: query.includes('"Supervisors"') ? (params[0] === 'lead@sfdph.org' ? [{ ok: 1 }] : [])
        : query.includes('AS cid') ? (tables.complaints ?? []).filter(row => params[1] || !row.archived).map(row => ({ cid: row.complaintId }))
        : query.includes('jsonb_array_elements_text') ? tables.complaints ?? []
        : query.includes('FROM "SewerBaitingRequests"') ? (tables.sewerBaitingRequests ?? [])
        : query.includes('"_311CaseNumber"') ? (tables.complaints ?? [])
          .filter(row => String(row._311CaseNumber ?? '').trim().toUpperCase() === String(params[0] ?? '').trim().toUpperCase())
          .filter(row => !params[1] || String(row.id) !== String(params[1]))
          .slice(0, 1).map(row => ({ id: row.id }))
        : query.includes('FROM "Complaints"') ? (tables.complaints ?? []).filter(row => row.complaintId === params[0]) : [],
    });
  },
});
mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
const {
  bulkCloseComplaintsServer,
  exportFilteredComplaintsServer,
  findExistingComplaintIds,
  importComplaintsBatchServer,
  loadCsvImportContext,
  saveInitialNotes,
} = await import('./complaints-csv.server');

const user = { id: 'u1', email: 'tech@sfdph.org' };
const row = {
  rowNumber: 2, complaintId: '9-1', caseNumber: '', locationId: '', dateReceived: '2026-12-20', dateAssigned: '', dateClosed: '', status: 'Open', locationType: 'Residential',
  complaintType: 'Animals and Pests / Rats', isRodentRelated: true, rawComplaintType: '', methodReceived: '311', address: '1 Main St', crossStreet: '', isIntersection: false, unitNumber: '',
  zipCode: '', blockLot: '', latitude: null, longitude: null, assignedInspectorId: 'u1', assignedInspectorLabel: '', facilityName: '', facilityOwnership: '', facilityContactName: '',
  facilityContactPhone: '', facilityContactEmail: '', complaintDetails: '', notes: [{ noteDate: '2026-12-20', note: 'Burrows seen' }, { noteDate: '2026-12-21', note: 'Called back' }],
} as NormalizedComplaintImportRow;

beforeEach(() => { tables = {}; failing = ''; });

describe('Complaint IDs already in the app', () => {
  const lead = { id: 'u2', email: 'lead@sfdph.org' };
  beforeEach(() => { tables.complaints = [{ id: 'c1', complaintId: '9-1', archived: false }, { id: 'c2', complaintId: '9-2', archived: true }]; });

  it('gives the list of archived ones only to supervisors', async () => {
    expect((await loadCsvImportContext(user)).existingComplaintIds).toEqual(['9-1']);
    expect((await loadCsvImportContext(lead)).existingComplaintIds).toEqual(['9-1', '9-2']);
  });

  it('still tells a technician an archived ID is taken, without a link they cannot open', async () => {
    expect(await findExistingComplaintIds(user, ['9-1', ' 9-2 '])).toEqual({ '9-1': { recordId: 'c1', complaintId: '9-1' }, '9-2': { recordId: '', complaintId: '9-2' } });
    expect((await findExistingComplaintIds(lead, ['9-2']))['9-2']?.recordId).toBe('c2');
  });

  it('skips an archived ID when the import runs', async () => {
    expect(await importComplaintsBatchServer(user, [{ ...row, complaintId: '9-2' }])).toMatchObject({ created: [], skippedDuplicates: ['9-2'] });
  });
});

describe('importing complaints from a CSV', () => {
  it('saves the complaint with all its notes, and skips it the second time', async () => {
    expect(await importComplaintsBatchServer(user, [row])).toMatchObject({ notesCreated: 2, failed: [], warnings: [] });
    expect(await importComplaintsBatchServer(user, [row])).toMatchObject({ created: [], skippedDuplicates: ['9-1'] });
    expect(tables.complaintNotes).toHaveLength(2);
  });

  it('rejects a 311 Case # already used by an archived complaint, ignoring case and spaces', async () => {
    tables.complaints = [{ id: 'c-old', complaintId: 'OLD-1', _311CaseNumber: ' 311-A ', archived: true }];
    const result = await importComplaintsBatchServer(user, [{ ...row, caseNumber: '311-a' }]);
    expect(result.created).toEqual([]);
    expect(result.failed).toEqual([{ rowNumber: 2, complaintId: '9-1', error: '311 Case # 311-a is already used by another complaint.' }]);
    expect(tables.complaints).toHaveLength(1);
  });

  it('allows blank 311 Case # values on separate complaints', async () => {
    const result = await importComplaintsBatchServer(user, [row, { ...row, complaintId: '9-2' }]);
    expect(result.created).toHaveLength(2);
    expect(result.failed).toEqual([]);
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

describe('exporting selected complaints to CSV', () => {
  const lead = { id: 'u2', email: 'lead@sfdph.org' };
  const baseQuery = { who: 'all' as const, q: '', status: 'Active' as const, sort: 'newest' as const };

  beforeEach(() => {
    tables.complaints = [
      { id: 'c1', complaintId: 'HHVC-1', address: '100 Market St', status: 'Open', dateReceived: '2026-12-22', assignedInspector: ['u1'], archived: false },
      { id: 'c2', complaintId: 'HHVC-2', address: '200 Mission St', status: 'Open', dateReceived: '2024-09-04', assignedInspector: ['u1'], archived: false },
      { id: 'c3', complaintId: 'HHVC-ARCH', address: '300 Folsom St', status: 'Closed', dateReceived: '2024-05-01', assignedInspector: ['u1'], archived: true },
    ];
  });

  it('exports only requested complaintIds in selection order and hides archived rows from non-supervisors', async () => {
    const techRes = await exportFilteredComplaintsServer(user, {
      ...baseQuery,
      complaintIds: ['c2', 'c3', 'c1', 'c2'],
    });
    expect(techRes.count).toBe(2);
    expect(techRes.truncated).toBe(false);
    const lines = techRes.csv.trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('HHVC-2');
    expect(lines[2]).toContain('HHVC-1');
    expect(techRes.csv).not.toContain('HHVC-ARCH');

    const supRes = await exportFilteredComplaintsServer(lead, {
      ...baseQuery,
      complaintIds: ['c3', 'c1'],
    });
    expect(supRes.count).toBe(2);
    expect(supRes.csv).toContain('HHVC-ARCH');
  });
});

describe('bulk closing selected complaints', () => {
  const lead = { id: 'u2', email: 'lead@sfdph.org' };

  beforeEach(() => {
    tables.complaints = [
      { id: 'c1', complaintId: 'HHVC-1', status: 'Open', dateClosed: null, assignedInspector: ['u1'], archived: false },
      { id: 'c2', complaintId: 'HHVC-2', status: 'Request Sent', dateClosed: '2024-09-10', assignedInspector: ['u9'], archived: false },
      { id: 'c3', complaintId: 'HHVC-3', status: 'Closed', dateClosed: '2026-12-01', assignedInspector: ['u1'], archived: false },
      { id: 'c4', complaintId: 'HHVC-4', status: 'Open', dateClosed: null, assignedInspector: ['u1'], archived: true },
    ];
  });

  it('lets a technician close only their own active non-closed complaints', async () => {
    const res = await bulkCloseComplaintsServer(user, ['c1', 'c2', 'c3', 'c4']);
    expect(res).toEqual({
      updatedCount: 1,
      skippedArchivedCount: 1,
      skippedAlreadyClosedCount: 1,
      skippedUnauthorizedCount: 1,
    });
    expect(tables.complaints?.find(r => r.id === 'c1')?.status).toBe('Closed');
    expect(String(tables.complaints?.find(r => r.id === 'c1')?.dateClosed)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(tables.complaints?.find(r => r.id === 'c2')?.status).toBe('Request Sent');
  });

  it('lets a supervisor close any active non-closed complaint while keeping existing dateClosed', async () => {
    const res = await bulkCloseComplaintsServer(lead, ['c1', 'c2', 'c3', 'c4']);
    expect(res).toEqual({
      updatedCount: 2,
      skippedArchivedCount: 1,
      skippedAlreadyClosedCount: 1,
      skippedUnauthorizedCount: 0,
    });
    expect(tables.complaints?.find(r => r.id === 'c2')).toMatchObject({
      status: 'Closed',
      dateClosed: '2024-09-10',
    });
  });
});
