/// <reference types="bun-types/test" />
import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real save and send code against a pretend database and mailbox. Nothing leaves this file.
type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};
let sent: Array<{ subject: string; html: string }> = [];
let mailDown = false;
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [a1, a3, a4, a5] = [id(1), id(3), id(4), id(5)] as [string, string, string, string];

const matches = (row: Row, filters: Row = {}) => Object.entries(filters).every(([key, value]) => {
  const held = [row[key] ?? []].flat();
  return value && typeof value === 'object' ? !('in' in value) || held.some(item => value.in.includes(item)) : held.includes(value);
});
const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    findOne: async ({ id: key, filters }: { id?: string; filters?: Row }) => rows().find(row => (key ? row.id === key : matches(row, filters))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: rows().filter(row => matches(row, filters)) }),
    bulkCreate: async ({ records, matchOn = [] }: { records: Row[]; matchOn?: string[] }) => ({ records: records.map(record => {
      const found = matchOn.length ? rows().find(row => matchOn.every(key => row[key] === record[key])) : undefined;
      if (found) return Object.assign(found, record);
      const made = { id: `${name}-${rows().length + 1}`, createdAt: new Date().toISOString(), ...(name === 'sewerBaitingRequests' ? { requestNumber: `SBR-NEW-${rows().length + 1}` } : {}), ...record };
      rows().push(made);
      return made;
    }) }),
    create: async ({ record }: { record: Row }) => { rows().push(record); return record; },
    delete: async ({ id: key }: { id: string }) => { tables[name] = rows().filter(row => row.id !== key); },
    update: async ({ id: key, record }: { id: string; record: Row }) => Object.assign(rows().find(row => row.id === key) ?? {}, record),
  };
};
const sql = async ({ query, params }: { query: string; params: string[] }) => ({
  rows: query.includes('FROM "ActivityAreas" a')
    ? tables.activityAreas!.filter(row => params[1]!.includes(row.id)).map(row => ({ ...row, complaintIds: row.complaints ?? [], complaintNumbers: [], sentRequests: 1, openRequestId: null }))
    : query.includes('AS id, "locationId"') ? tables.locations! : [],
});
const zite = new Proxy({} as Row, { get: (_, name: string) => (name === 'sql' ? sql : name === 'auth' ? { findAllUsers: async () => ({ records: [] }) } : table(name)) });
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }

mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: { subject: string; html: string }) => { if (mailDown) return { success: false }; sent.push(email); return { success: true }; } } }));
const { loadAgainDetail, requestAgain, settleMissedPlaces } = await import('./request-again.server');
const { requestsHere } = await import('./source-request.server');
const { sendRequestToPestec } = await import('./reports.server');

const user = { id: 'u1' };
const input = { requestId: 'r1', placeIds: [a1], different: 'The problem was fixed' as const, confirmOpen: false, additionalInformation: '' };
const again = (extra: Partial<Parameters<typeof requestAgain>[0]> = {}) => requestAgain({ ...input, ...extra }, user);
const find = (key: string) => tables.sewerBaitingRequests!.find(row => row.id === key)!;
const testMode = () => {
  process.env.ZITE_MAILTRAP_API_KEY = 'pretend';
  process.env.ZITE_MAILTRAP_SANDBOX_ID = 'pretend';
  tables.emailRecipients!.push({ recipientType: 'Pestec replies', email: 'replies@sfdph.org' });
};
// Every test file shares one process, so the settings go back afterwards.
const savedEnv = { ...process.env };
afterAll(() => { process.env = savedEnv as typeof process.env; });

beforeEach(() => {
  sent = [];
  mailDown = false;
  process.env.ZITE_MAILTRAP_API_KEY = '';
  process.env.ZITE_MAILTRAP_SANDBOX_ID = '';
  const area = (key: string, location: string, request: string, extra: Row = {}) => ({
    id: key, location, treatmentPoint: 'Catch basin', groupKey: 'g', pestsObserved: ['Rats'], signsObserved: ['Droppings'], signLevels: '{"Droppings":"High"}', dateObserved: '2026-12-01',
    latitude: 37.76, longitude: -122.42, photos: [{ url: `https://files.test/${key}.jpg`, filename: 'a.jpg' }], sewerBaitingRequests: [request], ...extra,
  });
  const request = (key: string, location: string, extra: Row) => ({
    id: key, requestNumber: `SBR-${key}`, status: 'Sent to Pestec', sentToPestecAt: '2026-12-02T18:00:00Z', createdAt: '2026-12-02T17:00:00Z', locationOfSewer: location, latitude: 37.76, longitude: -122.42, pestsObserved: ['Rats'], ...extra,
  });
  const reported = (key: string, on: string, location: string, treated: string) => ({ id: key, visit: [`v-${on}`], baitingRequest: [on], structureType: 'Catch basin', location, treated, sortOrder: 1 });
  tables = {
    emailRecipients: [{ recipientType: 'Pestec', email: 'crew@pestecipm.com' }],
    locations: [{ id: 'l1', kind: 'Street spot', address: '100 Main St', latitude: 37.76, longitude: -122.42 }, { id: 'l3', kind: 'Street spot', address: '300 Main St', latitude: 37.77, longitude: -122.42 }],
    complaints: [{ id: 'c1' }],
    activityAreas: [area(a1, '100 Main St', 'r1', { complaints: ['c1'] }), area(a3, '300 Main St', 'r3'), area(a4, '400 Main St', 'r3'), area(a5, '101 Main St', '')],
    requestSupport: [{ id: 's1', supportKey: `r1:${a5}`, request: ['r1'], activity: [a5] }],
    sewerBaitingRequests: [
      request('r1', '100 Main St', { pestecStatus: 'Could not treat', locationRecord: ['l1'], activityArea: [a1], complaint: ['c1'], foodAndGarbageSources: 'Open bin' }),
      request('r3', '300 Main St', { pestecStatus: 'Treated', locationRecord: ['l3'], activityArea: [a3, a4] }),
    ],
    pestecTreatmentVisits: ['r1', 'r3'].map(key => ({ id: `v-${key}`, baitingRequest: [key], visitType: 'Pulse baiting', dateResponded: '2026-12-10' })),
    pestecTreatmentLocations: [reported('p1', 'r1', '100 Main St', 'Not baited'), reported('p3', 'r3', '300 Main St', 'Baited'), reported('p4', 'r3', '400 Main St', 'Not baited')],
  };
});

describe('asking Pestec again', () => {
  it('makes a linked request for the same place and closes the old one', async () => {
    const result = await again({ additionalInformation: 'Bring a crew' });
    expect(result.sent).toBe(true);
    expect(find(result.id)).toMatchObject({
      previousRequestId: 'r1', whatSDifferent: 'The problem was fixed', submissionKey: expect.stringMatching(/^again:r1:/), activityArea: [a1], complaint: ['c1'], locationOfSewer: '100 Main St',
      additionalInformation: 'Bring a crew', foodAndGarbageSources: 'Open bin', activityLevel: 'High', status: 'Sent to Pestec', requestedBy: ['u1'],
    });
    expect(find(result.id).photosOrMaps).toHaveLength(1);
    expect(tables.requestSupport!.filter(row => row.request.includes(result.id)).map(row => row.activity)).toEqual([[a5]]);
    expect(find('r1')).toMatchObject({ pestecStatus: 'Closed', closeReason: `Asked again on ${result.requestNumber}.` });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.html).toContain('Where to treat (1)');
  });
  it('sends only the missed place of a partly treated request, which stays Treated', async () => {
    const result = await again({ requestId: 'r3', placeIds: [a4] });
    expect(find(result.id).activityArea).toEqual([a4]);
    expect(sent[0]!.html).toContain('Where to treat (1)');
    expect(find('r3').pestecStatus).toBe('Treated');
  });
  it('refuses a place that was baited, and needs at least one', async () => {
    await expect(again({ requestId: 'r3', placeIds: [a3] })).rejects.toThrow('Pestec already baited one of these locations.');
    await expect(again({ placeIds: [] })).rejects.toThrow('Choose at least one location.');
    expect(tables.sewerBaitingRequests).toHaveLength(2);
  });
  it('refuses while Pestec still has places to report', async () => {
    Object.assign(find('r1'), { pestecStatus: 'Responded' });
    await expect(again()).rejects.toThrow('Pestec can only be asked again about locations that weren’t baited.');
  });
  it('sends once when tapped twice', async () => {
    const [first, second] = [await again(), await again()];
    expect(second.id).toBe(first.id);
    expect(second.sent).toBe(true);
    expect(sent).toHaveLength(1);
  });
  it('keeps the first when two supervisors send at once, and tells the other', async () => {
    const results = await Promise.allSettled([again({ additionalInformation: 'From the first' }), again({ additionalInformation: 'From the second' })]);
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(String((results[1] as PromiseRejectedResult).reason)).toContain('Another supervisor just asked Pestec again.');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.html).toContain('From the first');
    expect(tables.sewerBaitingRequests!.filter(row => row.previousRequestId === 'r1').map(row => row.additionalInformation)).toEqual(['From the first']);
  });
  it('asks before adding to another open request, and stops at an unsent one', async () => {
    const other: Row = { id: 'r9', requestNumber: 'SBR-9', locationRecord: ['l1'], sentToPestecAt: '2026-12-03T18:00:00Z', pestecStatus: 'Awaiting Pestec' };
    tables.sewerBaitingRequests!.push(other);
    await expect(again()).rejects.toThrow('Pestec already has SBR-9 here.');
    other.sentToPestecAt = null;
    await expect(again({ confirmOpen: true })).rejects.toThrow('saved but not sent');
    other.demoSentAt = '2026-12-03T18:00:00Z';
    expect((await again()).sent).toBe(true);
  });
  it('sends another once the supervisor ticks the box', async () => {
    const other: Row = { id: 'r9', requestNumber: 'SBR-9', locationRecord: ['l1'], pestecStatus: 'Awaiting Pestec' };
    tables.sewerBaitingRequests!.push(other);
    other.sentToPestecAt = '2026-12-03T18:00:00Z';
    expect((await again({ confirmOpen: true })).sent).toBe(true);
  });
  it('copies a source placed on the map, and an area with no single place', async () => {
    Object.assign(find('r1'), { activityArea: [], sourceType: 'Catch basin', exactSpot: 'NW corner' });
    expect(find((await again({ placeIds: ['source'] })).id)).toMatchObject({ sourceType: 'Catch basin', exactSpot: 'NW corner', activityArea: [], pestsObserved: ['Rats'] });
    Object.assign(find('r3'), { activityArea: [], sourceType: 'Area', areaFeet: 200, pestecStatus: 'Could not treat' });
    expect(find((await again({ requestId: 'r3', placeIds: [] })).id)).toMatchObject({ sourceType: 'Area', areaFeet: 200 });
  });
  it('keeps the reason on a request a supervisor already closed', async () => {
    Object.assign(find('r1'), { pestecStatus: 'Closed', closeReason: 'Paved over' });
    await again();
    expect(find('r1').closeReason).toBe('Paved over');
    expect(sent[0]!.html).not.toContain('Paved over');
  });
  it('leaves the old request open after a test send', async () => {
    testMode();
    await again();
    expect(sent).toHaveLength(1);
    expect(find('r1').pestecStatus).toBe('Could not treat');
  });
  it('closes the old request when a failed send goes out later', async () => {
    mailDown = true;
    const saved = await again();
    expect(saved.sent).toBe(false);
    expect(find('r1').pestecStatus).toBe('Could not treat');
    mailDown = false;
    await sendRequestToPestec(saved.id, 'u1');
    expect(find('r1').pestecStatus).toBe('Closed');
  });
});

describe('requests already at a source', () => {
  it('finds an open and an unsent one, at a location or a pin on it', async () => {
    expect(await requestsHere({ locationRecordId: 'l1' })).toMatchObject({ openRequest: { id: 'r1', requestNumber: 'SBR-r1' }, unsentRequest: null });
    tables.sewerBaitingRequests!.push({ id: 'r9', requestNumber: 'SBR-9', locationRecord: ['l1'] });
    expect(await requestsHere({ latitude: 37.76, longitude: -122.42 })).toMatchObject({ openRequest: { id: 'r1' }, unsentRequest: { id: 'r9' } });
  });
  it('leaves out a test send, but not a saved or open request beside it', async () => {
    tables.sewerBaitingRequests!.push({ id: 'r8', requestNumber: 'SBR-8', locationRecord: ['l3'], status: 'Not sent', demoSentAt: '2026-12-20T18:00:00Z' });
    expect(await requestsHere({ locationRecordId: 'l3' })).toEqual({ openRequest: null, unsentRequest: null });
    tables.sewerBaitingRequests!.push({ id: 'r9', requestNumber: 'SBR-9', locationRecord: ['l3'], status: 'Not sent' });
    expect(await requestsHere({ locationRecordId: 'l3' })).toMatchObject({ openRequest: null, unsentRequest: { id: 'r9' } });
    find('r8').locationRecord = ['l1'];
    expect(await requestsHere({ locationRecordId: 'l1' })).toMatchObject({ openRequest: { id: 'r1' }, unsentRequest: null });
  });
  it('finds none once Pestec finished, at a new place, or for activity with no location', async () => {
    const none = { openRequest: null, unsentRequest: null };
    expect(await requestsHere({ locationRecordId: 'l3' })).toEqual(none);
    expect(await requestsHere({ latitude: 37.7, longitude: -122.4 })).toEqual(none);
    expect(await requestsHere({ locationRecordId: '' })).toEqual(none);
  });
});

describe('what a supervisor can do about missed places', () => {
  const detail = (key: string, supervisor = true) => loadAgainDetail(find(key) as Parameters<typeof loadAgainDetail>[0], supervisor);
  it('offers the missed places, with Pestec’s words to start from', async () => {
    tables.activityAreas!.find(row => row.id === a4)!.exactSpot = 'NW corner';
    const { askAgain, canSettle, nextRequest, previousRequest } = await detail('r3');
    expect(askAgain!.places).toEqual([{ id: a4, label: 'Catch basin, 400 Main St, NW corner', sure: true }]);
    expect(askAgain!.message).toContain('This is a second request for SBR-r3. On Dec 10, 2026, Pestec reported: Catch basin, 400 Main St');
    expect([canSettle, nextRequest, previousRequest]).toEqual([true, null, null]);
    expect((await detail('r1')).canSettle).toBe(false);
  });
  it('offers nothing to technicians, or once Pestec was asked again', async () => {
    expect(await detail('r3', false)).toMatchObject({ askAgain: null, canSettle: false });
    const { id: repeat, requestNumber } = await again({ requestId: 'r3', placeIds: [a4] });
    expect(await detail('r3')).toEqual({ askAgain: null, canSettle: false, previousRequest: null, nextRequest: { id: repeat, requestNumber, sent: true } });
    expect((await detail(repeat, false)).previousRequest).toEqual({ id: 'r3', requestNumber: 'SBR-r3' });
  });
  it('settles missed places with a reason and keeps the request Treated', async () => {
    await settleMissedPlaces({ requestId: 'r3', reason: 'Paved over' });
    expect(find('r3')).toMatchObject({ pestecStatus: 'Treated', closeReason: 'Paved over' });
    expect((await detail('r3')).canSettle).toBe(false);
    await expect(settleMissedPlaces({ requestId: 'r1', reason: 'Paved over' })).rejects.toThrow('Close this request instead.');
  });
  it('refuses to settle when every place was baited, or Pestec was asked again', async () => {
    await again({ requestId: 'r3', placeIds: [a4] });
    await expect(settleMissedPlaces({ requestId: 'r3', reason: 'Paved over' })).rejects.toThrow('Refresh the page');
    tables.pestecTreatmentLocations!.forEach(row => { row.treated = 'Baited'; });
    tables.sewerBaitingRequests!.pop();
    await expect(settleMissedPlaces({ requestId: 'r3', reason: 'Paved over' })).rejects.toThrow('Refresh the page');
  });
});
