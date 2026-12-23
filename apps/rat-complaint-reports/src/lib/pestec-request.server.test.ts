/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReviewSpot } from './activity-groups';

// Runs the real save and send code against a pretend database and mailbox. Nothing leaves this file.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let sent: Array<{ subject: string; html: string }> = [];

const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    findOne: async ({ id, filters }: { id?: string; filters?: Row }) => rows().find(row => (id ? row.id === id : Object.entries(filters ?? {}).every(([key, value]) => row[key] === value))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: rows().filter(row => Object.entries(filters ?? {}).every(([key, value]) => typeof value === 'object' || row[key] === value)) }),
    bulkCreate: async ({ records }: { records: Row[] }) => {
      const made = records.map((record, index) => ({ id: `${name}-${rows().length + index + 1}`, requestNumber: 'SBR-2026-00001', ...record }));
      rows().push(...made);
      return { records: made };
    },
    create: async ({ record }: { record: Row }) => { rows().push(record); return record; },
    update: async ({ id, record }: { id: string; record: Row }) => Object.assign(rows().find(row => row.id === id) ?? {}, record),
  };
};
const zite = new Proxy({} as Row, {
  get: (_, name: string) => (name === 'sql' ? async () => ({ rows: [] }) : name === 'auth' ? { findAllUsers: async () => ({ records: [] }) } : table(name)),
});
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }

mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: { subject: string; html: string }) => { sent.push(email); return { success: true }; } } }));
const { saveRequest } = await import('./activity-review.server');
const { sendRequestsToPestec } = await import('./reports.server');

const spot = (extra: Partial<ReviewSpot>) => ({
  id: 'a1', signs: [], signLevels: {}, activityLevel: '', pests: [], otherActivity: '', foodAndGarbageSources: '', harborageSitesObserved: '', treeWellsWithActivity: null,
  catchBasinsWithActivity: null, dateObserved: '2026-12-23', complaintIds: [], complaintNumbers: [], photos: [], ...extra,
}) as unknown as ReviewSpot;
const place = { latitude: 37.76, longitude: -122.42, address: '1 Test St', crossStreet: '', zipCode: '94110' };
const save = (newSpots: ReviewSpot[], supporting: ReviewSpot[], placed: { type: 'Catch basin'; exactSpot: string; areaFeet: null } | null) => saveRequest({
  submissionKey: 'k', item: { photoUrls: [] }, location: { id: 'l1' }, newSpots, sentSpots: [], complaintIds: [], supporting, placed, place,
} as unknown as Parameters<typeof saveRequest>[0], null, 'u1');

beforeEach(() => {
  sent = [];
  tables = { emailRecipients: [{ recipientType: 'Pestec', email: 'crew@pestecipm.com' }] };
});

describe('a baiting request to Pestec', () => {
  it('lists the pests behind a source placed on the map', async () => {
    const { request } = await save([], [spot({ pests: ['Rats'], signs: ['Droppings'] })], { type: 'Catch basin', exactSpot: 'NW corner', areaFeet: null });
    expect(request.pestsObserved).toEqual(['Rats']);
    expect(await sendRequestsToPestec([request.id], 'u1')).toEqual({ sent: true, reason: 'sent' });
    expect(sent[0]!.html).toContain('Rodent activity was found nearby.');
    expect(sent[0]!.html).toContain('>Rats<');
    expect(sent[0]!.html).not.toContain('Not specified');
    for (const part of ['Hello Pestec team,', 'Thank you for your help']) expect(sent[0]!.html).toContain(part);
  });

  it('asks for rats only when the same basin has larvae', async () => {
    const tag = 'Catch basin: mosquito larvae observed';
    tables.activityAreas = [{ id: 'a1', pestsObserved: ['Rats', 'Mosquitoes'], signsObserved: [], treatmentPoint: 'Catch basin', groupKey: 'g', otherActivity: tag }];
    const { request } = await save([spot({ pests: ['Rats', 'Mosquitoes'], otherActivity: tag })], [], null);
    await sendRequestsToPestec([request.id], 'u1');
    expect(sent[0]!.html).toContain('marked in the Treat column');
    expect(sent[0]!.html).not.toMatch(/mosquito|larvae|Other pest/i);
  });

  it('refuses a saved request with larvae and no rats', async () => {
    tables.sewerBaitingRequests = [{ id: 'r1', status: 'Not sent', pestsObserved: ['Other pest'], observedRodentActivity: [], otherActivity: 'Catch basin: mosquito larvae observed' }];
    await expect(sendRequestsToPestec(['r1'], 'u1')).rejects.toThrow('treatment failure notice');
    expect(sent).toHaveLength(0);
  });

  it('leaves a larvae-only basin out of a rat request, and names a request it refuses', async () => {
    const larvae = { id: 'a2', pestsObserved: [], signsObserved: [], treatmentPoint: 'Catch basin', groupKey: 'g', location: '9 Larvae St', otherActivity: 'Catch basin: mosquito larvae observed' };
    tables.activityAreas = [{ id: 'a1', pestsObserved: ['Rats'], signsObserved: [], treatmentPoint: 'Burrow', groupKey: 'g', location: '1 Test St' }, larvae];
    tables.sewerBaitingRequests = [
      { id: 'r1', requestNumber: 'SBR-1', status: 'Not sent', pestsObserved: ['Rats'], activityArea: ['a1', 'a2'] },
      { id: 'r2', requestNumber: 'SBR-2', status: 'Not sent', pestsObserved: [], activityArea: ['a2'] },
    ];
    await sendRequestsToPestec(['r1'], 'u1');
    expect(sent[0]!.html).toContain('>1 tree well burrow<');
    expect(sent[0]!.html).not.toMatch(/Larvae St|catch basin<|\d catch basin/);
    await expect(sendRequestsToPestec(['r2'], 'u1')).rejects.toThrow('SBR-2: Baiting requests are for rats');
    expect(sent).toHaveLength(1);
  });

  it('greets Pestec, thanks them and says plainly when a request was updated', async () => {
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Sent to Pestec', needsResend: true, sentToPestecAt: '2026-12-20T18:00:00Z', locationOfSewer: '1 Test St', pestsObserved: ['Rats'] }];
    await sendRequestsToPestec(['r1'], 'u1');
    expect(sent[0]!.subject).toContain('Updated baiting request SBR-1: 1 Test St');
    expect(sent[0]!.subject).not.toContain('UPDATED');
    for (const part of ['Hello Pestec team,', 'in place of the earlier email', 'Thank you for your help']) expect(sent[0]!.html).toContain(part);
  });
});
