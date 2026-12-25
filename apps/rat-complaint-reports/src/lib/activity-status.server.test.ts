/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Saves a "no activity found" record with the real code, against pretend rows, and looks at the complaint's status after.
type Row = Record<string, unknown>;
let complaint: Row = {};
let newer: boolean | Error = false;
let asked: unknown[] = [];
const quiet = { findOne: async () => undefined, findAll: async () => ({ records: [] }), update: async () => ({}), create: async () => ({}), bulkCreate: async () => ({ records: [{ id: 'made' }] }) };
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({ zite: new Proxy({} as Row, { get: (_, name: string) => {
  if (name === 'sql') return async ({ query, params }: { query: string; params: unknown[] }) => {
    if (!query.includes('AS newer')) return { rows: [] };
    asked = params;
    if (newer instanceof Error) throw newer;
    return { rows: [{ newer }] };
  };
  if (name === 'complaints') return { ...quiet, findOne: async () => complaint, update: async ({ record }: { record: Row }) => Object.assign(complaint, record) };
  return quiet;
} }) }));
const { saveActivity } = await import('./activity.server');

const LOGGED = '2026-12-20T18:00:00.000Z';
const nothingFound = async (status: string) => {
  complaint = { id: 'c1', status };
  await saveActivity({ submissionKey: 'none-1', complaintId: 'c1', location: '1 Test St', signsObserved: [], noActivityObserved: true, dateObserved: '2026-12-20', loggedAt: LOGGED } as unknown as Parameters<typeof saveActivity>[0], { id: 'u1' } as Parameters<typeof saveActivity>[1]);
  return complaint.status;
};

beforeEach(() => { newer = false; asked = []; });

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
  it('is not lowered when that can’t be checked', async () => {
    newer = new Error('No database');
    expect(await nothingFound('Request Sent')).toBe('Request Sent');
  });
});
