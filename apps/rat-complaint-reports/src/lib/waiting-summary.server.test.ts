/// <reference types="bun-types/test" />
import { afterAll, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';

// Runs the weekday automation's run against a pretend database, mailbox and step runner. Nothing leaves this file.
type Sent = { to: string[]; subject: string; html: string; idempotencyKey?: string };
let sent: Sent[] = [];
let mailDown = false;
let failureRows: Array<Record<string, unknown>> = [];
let supervisors: Array<{ email: string }> = [];
mock.module('zitejs/email', () => ({ Email: { send: async (email: Sent) => { sent.push(email); return { success: !mailDown }; } } }));
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => ({ rows: query.includes('"TreatmentFailures"') ? failureRows : [] }),
    auth: { findAllUsers: async () => ({ records: [] }) },
    emailRecipients: { findAll: async () => ({ records: [] }) },
    supervisors: { findAll: async () => ({ records: supervisors }) },
  },
}));
const { runWaitingSummary } = await import('./waiting-summary.server');

/** Like a durable run: a step that finished is replayed from what it saved, and one that threw runs again. */
const durableRun = () => {
  const saved = new Map<string, string>();
  const step: Parameters<typeof runWaitingSummary>[0] = {
    run: async (name, work) => {
      if (!saved.has(name)) saved.set(name, JSON.stringify(await work()));
      return JSON.parse(saved.get(name)!);
    },
  };
  return () => runWaitingSummary(step);
};

const failure = (id: string) => ({ id, standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], recordId: null, status: null });

beforeEach(() => {
  // Empty turns email test mode off.
  process.env.ZITE_MAILTRAP_API_KEY = '';
  sent = [];
  mailDown = false;
  failureRows = [failure('a1')];
  supervisors = [{ email: 'boss@sfdph.org' }];
  setSystemTime(new Date('2026-12-24T15:30:00Z'));
});

// The clock is shared with every other test file.
afterAll(() => { setSystemTime(); });

describe('the weekday waiting summary run', () => {
  it('sends nothing when nothing is waiting, even with nobody to send to', async () => {
    failureRows = [];
    supervisors = [];
    expect(await durableRun()()).toEqual({ day: '2026-12-24', sent: false });
    expect(sent).toEqual([]);
  });

  it('fails when the email does not send', async () => {
    mailDown = true;
    await expect(durableRun()()).rejects.toThrow('could not be sent');
  });

  it('fails when there is nobody to send to', async () => {
    supervisors = [];
    await expect(durableRun()()).rejects.toThrow('nobody to go to');
    expect(sent).toEqual([]);
  });

  it('sends the same message under the same key on a second attempt', async () => {
    const attempt = durableRun();
    mailDown = true;
    await expect(attempt()).rejects.toThrow();
    mailDown = false;
    // By the retry, more is waiting, the list has changed and it is the next day.
    failureRows = [failure('a1'), failure('a2')];
    supervisors = [{ email: 'other@sfdph.org' }];
    setSystemTime(new Date('2026-12-25T15:30:00Z'));
    expect(await attempt()).toMatchObject({ day: '2026-12-24', sent: true });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]!);
    expect(sent[0]).toMatchObject({ to: ['boss@sfdph.org'], idempotencyKey: 'waiting-summary-2026-12-24' });
  });
});
