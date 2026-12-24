/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { NormalizedPestecVisitImport } from './pestec-csv';

// Runs the real Pestec CSV import against a pretend database. Nothing leaves this file.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let failNoteOnce = false;

const matches = (row: Row, filters: Row = {}) => Object.entries(filters).every(([key, value]) => {
  const saved = row[key];
  return Array.isArray(saved) ? saved.includes(value) : saved === value;
});
const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    findOne: async ({ id, filters }: { id?: string; filters?: Row }) => rows().find(row => (id ? row.id === id : matches(row, filters))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: rows().filter(row => matches(row, filters)) }),
    bulkCreate: async ({ records, matchOn = [] }: { records: Row[]; matchOn?: string[] }) => {
      if (name === 'complaintNotes' && failNoteOnce) { failNoteOnce = false; throw new Error('database is busy'); }
      const saved = records.map(record => {
        const same = matchOn.length ? rows().find(row => matchOn.every(key => row[key] === record[key])) : undefined;
        if (same) return Object.assign(same, record);
        const made = { id: `${name}-${rows().length + 1}`, ...record };
        rows().push(made);
        return made;
      });
      return { records: saved };
    },
    update: async ({ id, record }: { id: string; record: Row }) => Object.assign(rows().find(row => row.id === id) ?? {}, record),
  };
};
const zite = new Proxy({} as Row, {
  get: (_, name: string) => (name === 'sql'
    ? async ({ query }: { query: string }) => ({ rows: query.includes('"Supervisors"') ? [{ '?column?': 1 }] : query.includes('"requestNumber"') ? [{ id: 'r1' }] : [] })
    : table(name)),
});
mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
const { importPestecVisitsBatchServer } = await import('./pestec-csv.server');

const supervisor = { id: 'u1', email: 'boss@sfdph.org' };
const location = {
  location: '100 Main St', structureType: 'Catch basin', structureId: '', latitude: 37.76, longitude: -122.42, treated: 'Baited', baitProduct: 'Blocks',
  baitPlaced: 2, baitConsumed: 1, baitUnit: 'Blocks', baitEaten: '1-25%', obstructed: false, obstructionTypes: [], standingWater: 'No', mosquitoesSeen: 'None',
  mosquitoLevel: null, notes: '',
};
const visit = {
  submissionKey: 'csv-1', requestNumber: 'SBR-1', dateResponded: '2026-12-20', visitType: 'Initial baiting', pestecTechnician: 'Tech',
  overallNotes: '', locations: [location, { ...location, location: '102 Main St' }], rowNumbers: [2, 3],
} as unknown as NormalizedPestecVisitImport;

beforeEach(() => {
  tables = { sewerBaitingRequests: [{ id: 'r1', requestNumber: 'SBR-1', complaint: ['c1'], pestecStatus: 'Awaiting Pestec' }] };
  failNoteOnce = false;
});

describe('importing a Pestec CSV', () => {
  it('skips a visit that was already imported in full', async () => {
    await importPestecVisitsBatchServer(supervisor, [visit]);
    const again = await importPestecVisitsBatchServer(supervisor, [visit]);
    expect(again).toMatchObject({ visitsCreated: 0, skippedDuplicates: 1, failed: [] });
    expect(tables.pestecTreatmentVisits).toHaveLength(1);
    expect(tables.pestecTreatmentLocations).toHaveLength(2);
    expect(tables.complaintNotes).toHaveLength(1);
  });

  it('finishes a visit when the same file is imported again after a failure', async () => {
    failNoteOnce = true;
    const first = await importPestecVisitsBatchServer(supervisor, [visit]);
    expect(first.failed).toHaveLength(1);
    expect(tables.complaintNotes ?? []).toHaveLength(0);

    const again = await importPestecVisitsBatchServer(supervisor, [visit]);
    expect(again).toMatchObject({ visitsCreated: 1, skippedDuplicates: 0, failed: [] });
    expect(tables.pestecTreatmentVisits).toHaveLength(1);
    expect(tables.pestecTreatmentLocations).toHaveLength(2);
    expect(tables.complaintNotes).toHaveLength(1);
  });
});
