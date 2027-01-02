/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { NormalizedPestecVisitImport } from './pestec-csv';
import { sfDayOf } from './pestec-timing';

// Runs the real Pestec CSV import against a pretend database. Nothing leaves this file.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let failNoteOnce = false;
let failObservationOnce = false;
let failEmail = false;
let sent: Row[] = [];
let requestNumbers: string[] = [];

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
      if ((name === 'pestecMosquitoObservations' || name === 'pestecCockroachObservations') && failObservationOnce) { failObservationOnce = false; throw new Error('observation table is busy'); }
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
    ? async ({ query, params = [] }: { query: string; params?: unknown[] }) => ({ rows: query.includes('"Supervisors"') ? [{ '?column?': 1 }] : query.includes('AS "requestNumber"') ? requestNumbers.slice(Number(params[0]), Number(params[0]) + 1_500).map(requestNumber => ({ requestNumber }))
        : query.includes('"requestNumber"') ? [{ id: 'r1' }] : [] })
    : table(name)),
});
mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: Row) => { sent.push(email); return { success: !failEmail, warnings: [] }; } } }));
const { importPestecVisitsBatchServer, loadPestecCsvImportContext } = await import('./pestec-csv.server');

const supervisor = { id: 'u1', email: 'boss@sfdph.org' };
const location = {
  location: '100 Main St', structureType: 'Catch basin', structureId: '', latitude: 37.76, longitude: -122.42, treated: 'Baited', baitProduct: 'Blocks',
  baitPlaced: 2, baitConsumed: 1, baitUnit: 'Blocks', baitEaten: '1-25%', obstructed: false, obstructionTypes: [], standingWater: 'No', mosquitoesSeen: 'None',
  mosquitoLevel: null, notes: '', obstructionNotes: '', evidenceOfActivity: ['Droppings'], missingHardware: ['Wire'], hardwareReplaced: true,
};
const visit = {
  submissionKey: 'csv-1', requestNumber: 'SBR-1', dateResponded: '2026-12-20', visitType: 'Initial baiting', pestecTechnician: 'Tech',
  overallNotes: '', locations: [location, { ...location, location: '102 Main St' }], rowNumbers: [2, 3],
} as unknown as NormalizedPestecVisitImport;

beforeEach(() => {
  tables = { sewerBaitingRequests: [{ id: 'r1', requestNumber: 'SBR-1', complaint: ['c1'], pestecStatus: 'Awaiting Pestec' }] };
  failNoteOnce = false;
  failObservationOnce = false;
  failEmail = false;
  sent = [];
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

  it('saves the node ID and the PUC ID', async () => {
    await importPestecVisitsBatchServer(supervisor, [{ ...visit, locations: [{ ...location, structureId: '100001', pucId: 'N-10001' }] } as unknown as NormalizedPestecVisitImport]);
    expect(tables.pestecTreatmentLocations![0]).toMatchObject({ structureId: '100001', pucId: 'N-10001' });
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

  it('dates the request by when Pestec visited, not by when the file was uploaded', async () => {
    const day = (value: unknown) => sfDayOf(String(value));
    const request = () => tables.sewerBaitingRequests![0]!;
    await importPestecVisitsBatchServer(supervisor, [visit]);
    for (const field of ['firstPestecResponseAt', 'lastPestecVisitAt', 'acknowledgedAt', 'emailFirstOpenedAt']) expect(day(request()[field])).toBe('2026-12-20');
    // An older visit imported later doesn't pass for the latest one.
    await importPestecVisitsBatchServer(supervisor, [{ ...visit, submissionKey: 'csv-0', dateResponded: '2026-12-10' }]);
    expect([request().firstPestecResponseAt, request().lastPestecVisitAt].map(day)).toEqual(['2026-12-10', '2026-12-20']);
  });

  it('knows every request number, however many there are', async () => {
    requestNumbers = Array.from({ length: 3_200 }, (_, index) => `SBR-${index}`);
    expect((await loadPestecCsvImportContext(supervisor)).knownRequestNumbers).toHaveLength(3_200);
  });

  it('saves hardware and evidence', async () => {
    await importPestecVisitsBatchServer(supervisor, [visit]);
    expect(tables.pestecTreatmentLocations?.[0]).toMatchObject({ evidenceOfActivity: ['Droppings'], missingHardware: ['Wire'], hardwareReplaced: true });
  });

  it('adds only the fixed row when a file holds just that row, and corrects the note', async () => {
    await importPestecVisitsBatchServer(supervisor, [visit]);
    Object.assign(tables.pestecTreatmentVisits![0]!, { reviewStatus: 'Reviewed', reviewedBy: ['u1'] });
    const fixed = { ...visit, locations: [{ ...location, location: '104 Main St' }], rowNumbers: [2] } as unknown as NormalizedPestecVisitImport;
    expect(await importPestecVisitsBatchServer(supervisor, [fixed])).toMatchObject({ locationsCreated: 1, skippedDuplicates: 0, failed: [] });
    expect(tables.pestecTreatmentLocations!.map(row => row.location)).toEqual(['100 Main St', '102 Main St', '104 Main St']);
    expect(tables.pestecTreatmentVisits).toHaveLength(1);
    expect(tables.pestecTreatmentVisits![0]).toMatchObject({ reviewStatus: 'New', reviewedBy: null });
    expect(tables.complaintNotes).toHaveLength(1);
    expect(String(tables.complaintNotes![0]!.note)).toContain('3 locations checked, 3 baited');
  });

  it('keeps two identical rows, and does not overwrite a saved place with other answers', async () => {
    const twins = { ...visit, locations: [location, location] } as unknown as NormalizedPestecVisitImport;
    await importPestecVisitsBatchServer(supervisor, [twins]);
    expect(tables.pestecTreatmentLocations).toHaveLength(2);
    expect(await importPestecVisitsBatchServer(supervisor, [twins])).toMatchObject({ skippedDuplicates: 1 });
    const changed = { ...visit, locations: [{ ...location, baitConsumed: 2 }] } as unknown as NormalizedPestecVisitImport;
    const result = await importPestecVisitsBatchServer(supervisor, [changed]);
    expect(result.failed[0]?.error).toContain('already saved for this visit with other answers');
    expect(tables.pestecTreatmentLocations!.map(row => row.baitConsumed)).toEqual([1, 1]);
  });
});

describe('importing an order from an invoice', () => {
  const order = { ...visit, submissionKey: 'inv-400001', pestecTechnician: 'Pestec (invoice)', overallNotes: 'From Pestec’s invoice, order 400001.', invoiceBaitTotal: 12, locations: [{ ...location, treated: 'Not baited', reasonNotBaited: 'Inaccessible' }, { ...location, location: '102 Main St' }] } as unknown as NormalizedPestecVisitImport;
  const routine = { ...order, requestNumber: '' };

  it('saves routine service with no request, and touches no request or complaint', async () => {
    const before = structuredClone(tables.sewerBaitingRequests);
    expect(await importPestecVisitsBatchServer(supervisor, [routine])).toMatchObject({ visitsCreated: 1, locationsCreated: 2, notesCreated: 0, failed: [] });
    expect(tables.pestecTreatmentVisits![0]).toMatchObject({ visitLabel: 'Routine service · Initial baiting · 2026-12-20', source: 'CSV import' });
    expect([tables.pestecTreatmentVisits![0]!, ...tables.pestecTreatmentLocations!].some(row => 'baitingRequest' in row)).toBe(false);
    expect(tables.sewerBaitingRequests).toEqual(before);
    expect(tables.complaintNotes ?? []).toHaveLength(0);
    expect(await importPestecVisitsBatchServer(supervisor, [routine])).toMatchObject({ visitsCreated: 0, skippedDuplicates: 1 });
  });

  it('saves the count in Each with its undiluted ounces, and links the product the catalog counts in Blocks', async () => {
    tables.pesticideProducts = [{ id: 'catalog1', productName: 'Bait A', recordedRegistrationNumber: '123-45', recordedUnit: 'Blocks', productCategory: 'Rodenticide', catalogStatus: 'Verified' }];
    const bait = { ...location, baitProduct: 'Bait A', baitPlaced: 6, baitUnit: 'Each', undilutedOz: 1.6932 };
    await importPestecVisitsBatchServer(supervisor, [{ ...routine, locations: [bait, { ...bait, location: '102 Main St', treated: 'Not baited' }] } as unknown as NormalizedPestecVisitImport]);
    expect(tables.pestecTreatmentLocations![0]).toMatchObject({ baitPlaced: 6, baitUnit: 'Each', undilutedQtyOz: 1.6932, baitProductRecord: ['catalog1'] });
    expect(tables.pestecTreatmentLocations![1]).toMatchObject({ baitPlaced: null, baitUnit: null, undilutedQtyOz: null });
  });

  it('finishes an order that stopped partway, and knows the rows with ounces it already saved', async () => {
    const bait = { ...location, baitProduct: 'Bait A', baitPlaced: 6, baitUnit: 'Each', undilutedOz: 1.6932 };
    const weighedOrder = { ...routine, locations: [bait, { ...bait, location: '102 Main St' }] } as unknown as NormalizedPestecVisitImport;
    await importPestecVisitsBatchServer(supervisor, [weighedOrder]);
    tables.pestecTreatmentLocations!.pop();
    expect(await importPestecVisitsBatchServer(supervisor, [weighedOrder])).toMatchObject({ locationsCreated: 1, failed: [] });
    expect(tables.pestecTreatmentLocations!.map(row => row.location)).toEqual(['100 Main St', '102 Main St']);
  });

  it('still needs a request number for a spreadsheet', async () => {
    const result = await importPestecVisitsBatchServer(supervisor, [{ ...visit, requestNumber: '' }]);
    expect(result.failed[0]?.error).toBe('This visit has no Request Number.');
    expect(tables.pestecTreatmentVisits ?? []).toHaveLength(0);
  });

  it('saves the printed invoice total and explicit not-baited reason', async () => {
    await importPestecVisitsBatchServer(supervisor, [order]);
    expect(tables.pestecTreatmentVisits![0]).toMatchObject({ invoiceBaitTotal: 12 });
    expect(tables.pestecTreatmentLocations![0]).toMatchObject({ treated: 'Not baited', reasonNotBaited: 'Inaccessible' });
  });

  it('tracks invoice mosquito and cockroach sightings by visit and treatment location, without duplicates', async () => {
    const sighting = { ...location, observedPests: ['Mosquitoes', 'Cockroaches'], invoiceEvidence: 'Mosquitoes, American Cockroaches' };
    const invoice = { ...order, locations: [sighting] } as unknown as NormalizedPestecVisitImport;
    await importPestecVisitsBatchServer(supervisor, [invoice]);
    expect(tables.pestecMosquitoObservations).toMatchObject([{
      observation: 'Mosquitoes observed', observedOn: invoice.dateResponded,
      pestecTreatmentVisit: [tables.pestecTreatmentVisits![0]!.id],
      pestecTreatmentLocation: [tables.pestecTreatmentLocations![0]!.id], invoiceEvidence: 'Mosquitoes, American Cockroaches',
    }]);
    expect(tables.pestecCockroachObservations).toMatchObject([{
      observation: 'Cockroaches observed', observedOn: invoice.dateResponded,
      pestecTreatmentVisit: [tables.pestecTreatmentVisits![0]!.id],
      pestecTreatmentLocation: [tables.pestecTreatmentLocations![0]!.id], invoiceEvidence: 'Mosquitoes, American Cockroaches',
    }]);
    await importPestecVisitsBatchServer(supervisor, [invoice]);
    expect(tables.pestecMosquitoObservations).toHaveLength(1);
    expect(tables.pestecCockroachObservations).toHaveLength(1);
  });

  it('retries tracking invoice sightings after the treatment rows were saved', async () => {
    failObservationOnce = true;
    const invoice = { ...order, locations: [{ ...location, observedPests: ['Cockroaches'], invoiceEvidence: 'American Cockroaches' }] } as unknown as NormalizedPestecVisitImport;
    expect((await importPestecVisitsBatchServer(supervisor, [invoice])).failed).toHaveLength(1);
    expect(tables.pestecTreatmentLocations).toHaveLength(1);
    expect(await importPestecVisitsBatchServer(supervisor, [invoice])).toMatchObject({ failed: [] });
    expect(tables.pestecCockroachObservations).toHaveLength(1);
  });

  it('saves an order once, even when a number is read another way the next time', async () => {
    await importPestecVisitsBatchServer(supervisor, [order]);
    expect(String(tables.complaintNotes![0]!.note)).toContain('visit imported (invoice) for SBR-1');
    const reread = { ...order, locations: [{ ...location, structureId: '3249' }, { ...location, location: '102 Main St' }] } as unknown as NormalizedPestecVisitImport;
    expect(await importPestecVisitsBatchServer(supervisor, [reread])).toMatchObject({ skippedDuplicates: 1, locationsCreated: 0, failed: [] });
    expect(tables.pestecTreatmentLocations).toHaveLength(2);
  });

  it('refuses a saved order that comes back for another request', async () => {
    await importPestecVisitsBatchServer(supervisor, [routine]);
    const result = await importPestecVisitsBatchServer(supervisor, [order]);
    expect(result.failed[0]?.error).toContain('already saved with another answer');
    expect(tables.pestecTreatmentLocations).toHaveLength(2);
  });

  it('refuses a request that was made after the work', async () => {
    Object.assign(tables.sewerBaitingRequests![0]!, { createdAt: '2026-12-21T18:00:00Z' });
    const result = await importPestecVisitsBatchServer(supervisor, [order]);
    expect(result.failed[0]?.error).toContain('This work was done before SBR-1 was made (2026-12-21)');
    expect(tables.pestecTreatmentVisits ?? []).toHaveLength(0);
    expect(await importPestecVisitsBatchServer(supervisor, [routine])).toMatchObject({ visitsCreated: 1, failed: [] });
  });

  it('sends no mosquito alert for routine service, and leaves an unasked question blank', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const buggy = { ...location, mosquitoesSeen: 'Larvae', mosquitoLevel: 'High' };
    const result = await importPestecVisitsBatchServer(supervisor, [{ ...routine, dateResponded: today, locations: [buggy, { ...location, location: '102 Main St', mosquitoesSeen: null }] } as unknown as NormalizedPestecVisitImport]);
    expect(result).toMatchObject({ visitsCreated: 1, mosquitoAlertsSent: 0, failed: [] });
    expect(sent).toHaveLength(0);
    expect(tables.pestecTreatmentLocations!.map(row => row.mosquitoesSeen)).toEqual(['Larvae', null]);
  });
});

describe('mosquito alerts from an import', () => {
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const buggy = { ...location, location: '9 Pond St', mosquitoesSeen: 'Larvae', mosquitoLevel: 'High' };
  const seen = (dateResponded: string, locations: unknown[] = [location, buggy]) => ({ ...visit, dateResponded, locations }) as unknown as NormalizedPestecVisitImport;
  beforeEach(() => { tables.emailRecipients = [{ id: 'e1', recipientType: 'Mosquito alerts', email: 'bugs@example.com' }]; });

  it('emails the list once, with only the places that had mosquitoes', async () => {
    expect(await importPestecVisitsBatchServer(supervisor, [seen(day(3))])).toMatchObject({ mosquitoAlertsSent: 1, failed: [] });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toEqual(['bugs@example.com']);
    expect(String(sent[0]!.html)).toContain('9 Pond St');
    expect(String(sent[0]!.html)).not.toContain('100 Main St');
    expect(await importPestecVisitsBatchServer(supervisor, [seen(day(3))])).toMatchObject({ mosquitoAlertsSent: 0, skippedDuplicates: 1 });
    expect(sent).toHaveLength(1);
  });

  it('sends again only for mosquitoes in rows added later', async () => {
    await importPestecVisitsBatchServer(supervisor, [seen(day(3))]);
    await importPestecVisitsBatchServer(supervisor, [seen(day(3), [{ ...buggy, location: '11 Pond St' }])]);
    expect(sent).toHaveLength(2);
    expect(String(sent[1]!.html)).toContain('11 Pond St');
    expect(String(sent[1]!.html)).not.toContain('9 Pond St');
    expect(sent[1]!.idempotencyKey).not.toBe(sent[0]!.idempotencyKey);
  });

  it('keeps the visit when the email fails, says so, and retries only the email', async () => {
    failEmail = true;
    const first = await importPestecVisitsBatchServer(supervisor, [seen(day(3))]);
    expect(first).toMatchObject({ visitsCreated: 1, mosquitoAlertsSent: 0 });
    expect(first.failed[0]?.error).toContain('mosquito alert email did not send');
    failEmail = false;
    expect(await importPestecVisitsBatchServer(supervisor, [seen(day(3))])).toMatchObject({ visitsCreated: 0, locationsCreated: 0, mosquitoAlertsSent: 1, failed: [] });
    expect(tables.pestecTreatmentLocations).toHaveLength(2);
  });

  it('retries the second alert too, when rows added later could not be emailed', async () => {
    await importPestecVisitsBatchServer(supervisor, [seen(day(3))]);
    const later = seen(day(3), [{ ...buggy, location: '11 Pond St' }]);
    failEmail = true;
    await importPestecVisitsBatchServer(supervisor, [later]);
    failEmail = false;
    expect(await importPestecVisitsBatchServer(supervisor, [later])).toMatchObject({ locationsCreated: 0, mosquitoAlertsSent: 1, failed: [] });
    expect(String(sent.at(-1)!.html)).toContain('11 Pond St');
  });

  it('sends nothing for old records or when no mosquitoes were seen', async () => {
    await importPestecVisitsBatchServer(supervisor, [seen(day(60)), { ...seen(day(3), [location]), submissionKey: 'csv-2' }]);
    expect(sent).toHaveLength(0);
  });
});
