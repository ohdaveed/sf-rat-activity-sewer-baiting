/// <reference types="bun-types/test" />
import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

// Runs the real routing code against a pretend mailbox. Nothing leaves this file.
type Sent = { to: string[]; cc?: string[]; replyTo?: string; subject: string; html: string; idempotencyKey?: string };
let sent: Sent[] = [];
let caught = 0;
let replies: Array<{ email: string }> = [];
mock.module('zitejs/db', () => ({ zite: { emailRecipients: { findAll: async () => ({ records: replies }) } } }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: Sent) => { sent.push(email); return { success: true }; } } }));
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => { caught += 1; return new Response('{}'); }) as unknown as typeof fetch;
const { sendOutgoingEmail } = await import('./outgoing-email.server');

const email = { to: ['crew@pestecipm.com'], cc: ['boss@example.com'], replyTo: 'tech@example.com', subject: 'Baiting request', html: '<p>Hi</p>', idempotencyKey: 'k' };
const testMode = (on: boolean) => {
  for (const name of ['ZITE_MAILTRAP_API_KEY', 'ZITE_MAILTRAP_SANDBOX_ID']) {
    if (on) process.env[name] = 'x'; else delete process.env[name];
  }
};
beforeEach(() => { sent = []; caught = 0; replies = [{ email: 'tester@example.com' }]; testMode(true); });
afterAll(() => { testMode(false); globalThis.fetch = realFetch; });

describe('email test mode', () => {
  it('sends only to the test address and says who it was for', async () => {
    expect(await sendOutgoingEmail(email)).toMatchObject({ success: true, testInbox: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: ['tester@example.com'], replyTo: 'tester@example.com', subject: '[Test] Baiting request', idempotencyKey: 'test-k' });
    expect(sent[0]!.cc).toBeUndefined();
    expect(sent[0]!.html).toContain('would go to crew@pestecipm.com, boss@example.com');
    expect(caught).toBe(0);
  });
  it('is caught by Mailtrap when no test address is saved', async () => {
    replies = [];
    expect(await sendOutgoingEmail(email)).toMatchObject({ success: true, testInbox: true });
    expect(sent).toHaveLength(0);
    expect(caught).toBe(1);
  });
  it('names the app that sent it', async () => {
    replies = [];
    const before = globalThis.fetch;
    const senders: string[] = [];
    globalThis.fetch = (async (_: string, init?: RequestInit) => { senders.push(JSON.parse(String(init?.body)).from.name); return new Response('{}'); }) as unknown as typeof fetch;
    try {
      await sendOutgoingEmail({ ...email, appName: 'Pestec Treatment Report' });
      await sendOutgoingEmail(email);
    } finally {
      globalThis.fetch = before;
    }
    expect(senders).toEqual(['Pestec Treatment Report (test)', 'SF Vector Activity and Treatment Tracker (test)']);
  });
  it('sends to the real recipients once it is off', async () => {
    testMode(false);
    expect(await sendOutgoingEmail(email)).toMatchObject({ testInbox: false });
    expect(sent[0]).toMatchObject({ to: email.to, cc: email.cc, subject: email.subject });
  });
});

describe('a photo that never loads', () => {
  it('is left out, and the test email still goes to Mailtrap', async () => {
    replies = [];
    const shortWait = AbortSignal.timeout.bind(AbortSignal);
    const timeout = spyOn(AbortSignal, 'timeout').mockImplementation(() => shortWait(5));
    const before = globalThis.fetch;
    globalThis.fetch = ((url: string, init?: RequestInit) => {
      if (!String(url).startsWith('https://uploads.example.com/')) return before(url, init);
      return new Promise((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('timed out'))); });
    }) as typeof fetch;
    try {
      const result = await Promise.race([
        sendOutgoingEmail({ ...email, attachments: [{ filename: 'a.jpg', url: 'https://uploads.example.com/a.jpg' }] }),
        new Promise(resolve => setTimeout(() => resolve('stuck'), 200)),
      ]);
      expect(result).toMatchObject({ success: true, warnings: ['Not attached: a.jpg'] });
    } finally {
      globalThis.fetch = before;
      timeout.mockRestore();
    }
  });
});
