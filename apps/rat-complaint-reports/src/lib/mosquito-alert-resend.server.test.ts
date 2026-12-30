/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Sends a missed alert with the real code, against one pretend record and a pretend mail service.
type Row = Record<string, any>;
let area: Row | undefined;
let supervisor = false;
let works = true;
let sent: Row[] = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async (mail: Row) => { if (works) sent.push(mail); return { success: works }; } } }));
const none = { findOne: async () => undefined, findAll: async () => ({ records: [] }) };
mock.module('zitejs/db', () => ({ zite: new Proxy({} as Row, { get: (_, name: string) => {
  if (name === 'sql') return async ({ query }: { query: string }) => {
    if (query.includes('AS "technicianName"')) return { rows: [{ technicianName: 'Test Technician', appliedAt: null }] };
    if (query.includes('AS pesticide')) return { rows: [{ id: 'a1', pesticide: 'FourStar Briquet, 1 briquet' }] };
    return { rows: supervisor && query.includes('upervisors') ? [{}] : [] };
  };
  if (name === 'activityAreas') return { ...none, findOne: async () => area, update: async ({ record }: { record: Row }) => Object.assign(area!, record) };
  return none;
} }) }));
const { resendMosquitoAlert } = await import('./mosquito-alert-resend.server');

const user = { id: 'u1', email: 'tech@example.com', name: 'Test Technician' };
const send = (who = user) => resendMosquitoAlert('a1', who);

beforeEach(() => {
  supervisor = false; works = true; sent = [];
  area = { id: 'a1', addedBy: ['u1'], location: '1 Test St', mosquitoReportType: 'Field visit', mosquitoObservedAt: '2026-12-26T18:30:00.000Z', dateObserved: '2026-12-26', standingWaterSource: 'Catch basin', mosquitoStandingWater: 'Yes', mosquitoLifeStage: ['Larvae'], mosquitoLevel: 'High', pestsObserved: ['Mosquitoes'], photos: [] };
});

describe('sending a missed mosquito alert', () => {
  it('sends what was logged, then records when', async () => {
    await send();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('Catch basin mosquito report (High) - 1 Test St - pesticide applied');
    expect(Date.parse(area!.mosquitoAlertSentAt)).toBeGreaterThan(0);
  });
  it('never sends one that already went out', async () => {
    area!.mosquitoAlertSentAt = '2026-12-26T18:31:00.000Z';
    await send();
    expect(sent).toHaveLength(0);
  });
  it('can be tried again after it fails', async () => {
    works = false;
    await expect(send()).rejects.toThrow('did not go out');
    expect(area!.mosquitoAlertSentAt).toBeUndefined();
    works = true;
    await send();
    expect(sent).toHaveLength(1);
  });
  it('is only for whoever logged it or a supervisor', async () => {
    const other = { ...user, id: 'u2' };
    await expect(send(other)).rejects.toThrow('Only the technician');
    supervisor = true;
    await send(other);
    expect(sent).toHaveLength(1);
  });
  it('refuses a report that is gone or has no mosquitoes', async () => {
    area!.mosquitoReportType = null;
    await expect(send()).rejects.toThrow('no longer exists');
    area = undefined;
    await expect(send()).rejects.toThrow('no longer exists');
  });
});
