/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Saves a "no activity found" record with the real code, against pretend rows, and looks at the complaint's status after.
type Row = Record<string, unknown>;
let complaint: Row = {};
let newer: boolean | Error = false;
let asked: unknown[] = [];
let askedSql = '';
let onSave = () => {};
let created: Row[] = [];
let mail: boolean[] = [];
let tries = 0;
let marked: Row[] = [];
const quiet = { findOne: async () => undefined, findAll: async () => ({ records: [] }), update: async () => ({}), create: async () => ({}), bulkCreate: async ({ records }: { records: Row[] }) => { onSave(); created.push(...records); return { records: [{ id: 'made' }] }; } };
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => { tries += 1; return { success: mail.shift() ?? true }; } } }));
mock.module('zitejs/db', () => ({ zite: new Proxy({} as Row, { get: (_, name: string) => {
  if (name === 'sql') return async ({ query, params }: { query: string; params: unknown[] }) => {
    if (!query.includes('AS newer')) return { rows: [] };
    asked = params;
    askedSql = query;
    if (newer instanceof Error) throw newer;
    return { rows: [{ newer }] };
  };
  if (name === 'complaints') return { ...quiet, findOne: async () => ({ ...complaint }), update: async ({ record }: { record: Row }) => Object.assign(complaint, record) };
  if (name === 'activityAreas') return { ...quiet, update: async (change: Row) => { marked.push(change); return {}; } };
  return quiet;
} }) }));
const { saveActivity } = await import('./activity.server');

const LOGGED = '2026-12-20T18:00:00.000Z';
const nothingFound = async (status: string) => {
  complaint = { id: 'c1', status };
  await saveActivity({ submissionKey: 'none-1', complaintId: 'c1', location: '1 Test St', signsObserved: [], noActivityObserved: true, dateObserved: '2026-12-20', loggedAt: LOGGED } as unknown as Parameters<typeof saveActivity>[0], { id: 'u1' } as Parameters<typeof saveActivity>[1]);
  return complaint.status;
};

beforeEach(() => { newer = false; asked = []; onSave = () => {}; created = []; mail = []; tries = 0; marked = []; });

describe('the complaint status after "No activity found"', () => {
  it('becomes No Activity when it is the latest thing recorded', async () => {
    for (const status of ['Open', 'Inspected', 'Request Sent']) expect(await nothingFound(status)).toBe('No Activity');
  });
  it('stays as it is when something was recorded after it', async () => {
    newer = true;
    for (const status of ['Inspected', 'Request Sent', 'Open']) expect(await nothingFound(status)).toBe(status);
    // Compared by when the technician recorded it, not when the phone got to send it.
    expect(asked).toEqual(['c1', 'made', '2026-12-20', LOGGED]);
  });
  it('counts a request sent from the visit day on, when the visit was entered on a later day', async () => {
    await nothingFound('Request Sent');
    expect(askedSql).toContain(`($3::date < ($4::timestamptz AT TIME ZONE 'America/Los_Angeles')::date AND (r."sentToPestecAt" AT TIME ZONE 'America/Los_Angeles')::date >= $3::date)`);
  });
  it('is not lowered when that can’t be checked', async () => {
    newer = new Error('No database');
    expect(await nothingFound('Request Sent')).toBe('Request Sent');
  });
});

type Input = Parameters<typeof saveActivity>[0];
const user = { id: 'u1' } as Parameters<typeof saveActivity>[1];

describe('the complaint status after activity is logged', () => {
  const logged = async (status: string, answers: Partial<Input>) => {
    complaint = { id: 'c1', status };
    await saveActivity({ submissionKey: `found-${status}`, complaintId: 'c1', location: '1 Test St', signsObserved: [], loggedAt: LOGGED, ...answers } as unknown as Input, user);
    return complaint.status;
  };
  it('becomes Inspected when only mosquitoes were found', async () => {
    for (const status of ['Open', 'No Activity']) expect(await logged(status, { pestsObserved: ['Mosquitoes'] })).toBe('Inspected');
  });
  it('becomes Inspected when rats were found', async () => {
    expect(await logged('Open', { pestsObserved: ['Rats'], signsObserved: ['Droppings'] })).toBe('Inspected');
  });
  it('stays Closed', async () => {
    expect(await logged('Closed', { pestsObserved: ['Cockroaches'] })).toBe('Closed');
  });
});

describe('a complaint closed while the activity was saving', () => {
  it('stays closed', async () => {
    complaint = { id: 'c1', status: 'Open' };
    onSave = () => { complaint.status = 'Closed'; };
    await saveActivity({ submissionKey: 'rats-1', complaintId: 'c1', location: '1 Test St', signsObserved: ['Droppings'], pestsObserved: ['Rats'], loggedAt: LOGGED } as unknown as Input, user);
    expect(complaint.status).toBe('Closed');
  });
});

describe('the location type taken from a complaint', () => {
  it('is saved as Other when activity has no such choice', async () => {
    complaint = { id: 'c1', status: 'Open', locationType: 'City Owned Property' };
    await saveActivity({ submissionKey: 'none-2', complaintId: 'c1', location: '1 Test St', signsObserved: [], noActivityObserved: true, loggedAt: LOGGED } as unknown as Input, user);
    expect(created.find(row => row.submissionKey === 'none-2')?.locationType).toBe('Other');
  });
});

describe('the mosquito alert email', () => {
  const save = () => saveActivity({ submissionKey: 'mosquito-1', location: '1 Test St', signsObserved: [], pestsObserved: ['Mosquitoes'], loggedAt: LOGGED } as unknown as Input, user);
  it('is tried once more when the first try fails', async () => {
    mail = [false, true];
    expect((await save()).alertFailed).toBeUndefined();
    expect(tries).toBe(2);
    expect(marked).toEqual([{ id: 'made', record: { mosquitoAlertSentAt: expect.any(String) } }]);
  });
  it('is reported when both tries fail, and the activity stays saved', async () => {
    mail = [false, false];
    expect(await save()).toEqual({ id: 'made', deduplicated: false, alertFailed: true });
    expect(marked).toEqual([]);
  });
});
