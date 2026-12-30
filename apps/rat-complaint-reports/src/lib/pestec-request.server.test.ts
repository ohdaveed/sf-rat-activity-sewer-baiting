/// <reference types="bun-types/test" />
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReviewSpot } from './activity-groups';

// Runs the real save and send code against a pretend database and mailbox. Nothing leaves this file.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
type Sent = { to: string[]; cc?: string[]; subject: string; html: string; idempotencyKey?: string };
let sent: Sent[] = [];
/** The staff notices, kept apart from what Pestec gets. */
let staff: Sent[] = [];
let users: Row[] = [];
let failFor = '';
/** Runs while the email to Pestec is on its way. */
let duringSend: () => void = () => {};
/** How many saves of a request fail, one after another. */
let failedSaves = 0;

const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    // A copy, as the real database gives: a record read earlier doesn't change by itself.
    findOne: async ({ id, filters }: { id?: string; filters?: Row }) => structuredClone(rows().find(row => (id ? row.id === id : Object.entries(filters ?? {}).every(([key, value]) => row[key] === value)))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: rows().filter(row => Object.entries(filters ?? {}).every(([key, value]) => typeof value === 'object' || row[key] === value)) }),
    bulkCreate: async ({ records }: { records: Row[] }) => {
      const made = records.map((record, index) => ({ id: `${name}-${rows().length + index + 1}`, requestNumber: 'SBR-2026-00001', ...record }));
      rows().push(...made);
      return { records: made };
    },
    create: async ({ record }: { record: Row }) => { rows().push(record); return record; },
    update: async ({ id, record }: { id: string; record: Row }) => {
      if (name === 'sewerBaitingRequests' && failedSaves > 0) { failedSaves -= 1; throw new Error('database is down'); }
      return Object.assign(rows().find(row => row.id === id) ?? {}, record);
    },
  };
};
const zite = new Proxy({} as Row, {
  get: (_, name: string) => (name === 'sql' ? async () => ({ rows: [] }) : name === 'auth' ? { findAllUsers: async () => ({ records: users }) } : table(name)),
});
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }

mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: Sent) => { if (failFor && email.subject.includes(failFor)) return { success: false }; if (email.subject.includes('request sent to Pestec')) staff.push(email); else { sent.push(email); duringSend(); } return { success: true }; } } }));
const { saveRequest, sendEach } = await import('./activity-review.server');
const { loadRequestedPoints, loadRequestLocation, openTestReportForm, pestecAddresses, sendRequestToPestec } = await import('./reports.server');
const { isDeletableRequest } = await import('./baiting-logic');

const spot = (extra: Partial<ReviewSpot>) => ({
  id: 'a1', signs: [], signLevels: {}, activityLevel: '', pests: [], otherActivity: '', foodAndGarbageSources: '', harborageSitesObserved: '', treeWellsWithActivity: null,
  catchBasinsWithActivity: null, dateObserved: '2026-12-23', complaintIds: [], complaintNumbers: [], photos: [], ...extra,
}) as unknown as ReviewSpot;
const place = { latitude: 37.76, longitude: -122.42, address: '1 Test St', crossStreet: '', zipCode: '94110' };
const save = (newSpots: ReviewSpot[], supporting: ReviewSpot[], placed: { type: 'Sewer manhole'; exactSpot: string; areaFeet: null } | null) => saveRequest({
  submissionKey: 'k', item: { photoUrls: [] }, location: { id: 'l1' }, newSpots, sentSpots: [], complaintIds: [], supporting, placed, place,
} as unknown as Parameters<typeof saveRequest>[0], null, 'u1');

// Every test file shares one process, so the settings go back afterwards.
const savedEnv = { ...process.env };
afterEach(() => { process.env = { ...savedEnv } as typeof process.env; });
beforeEach(() => {
  sent = [];
  staff = [];
  users = [];
  failFor = '';
  duringSend = () => {};
  failedSaves = 0;
  tables = { emailRecipients: [{ recipientType: 'Pestec', email: 'crew@pestecipm.com' }] };
});

describe('a baiting request to Pestec', () => {
  it('lists the pests behind a source placed on the map', async () => {
    const { request } = await save([], [spot({ pests: ['Rats'], signs: ['Droppings'] })], { type: 'Sewer manhole', exactSpot: 'NW corner', areaFeet: null });
    expect(request.pestsObserved).toEqual(['Rats']);
    expect(await sendRequestToPestec(request.id, 'u1')).toEqual({ sent: true, reason: 'sent' });
    expect(sent[0]!.html).toContain('We found rodent activity nearby.');
    expect(sent[0]!.html).toContain('Rats: droppings');
    expect(sent[0]!.html).not.toContain('Not specified');
    // The placed source is the place to treat, so it is on the list.
    for (const part of ['Where to treat (1)', '1. Sewer manhole', 'Northwest corner']) expect(sent[0]!.html).toContain(part);
    for (const part of ['Baiting request</h1>', 'For questions, reply to this email or call ', 'This email does not include complaint details.']) expect(sent[0]!.html).toContain(part);
  });

  it('asks for rats only when the same pin has larvae', async () => {
    const tag = 'Catch basin: mosquito larvae observed';
    tables.activityAreas = [{ id: 'a1', pestsObserved: ['Rats', 'Mosquitoes'], signsObserved: [], treatmentPoint: 'Sewer manhole', groupKey: 'g', otherActivity: tag }];
    const { request } = await save([spot({ pests: ['Rats', 'Mosquitoes'], otherActivity: tag })], [], null);
    await sendRequestToPestec(request.id, 'u1');
    expect(sent[0]!.html).toContain('listed under “Where to treat”');
    expect(sent[0]!.html).not.toMatch(/mosquito|larvae|Other pest/i);
  });

  it('refuses a saved request with larvae and no rats', async () => {
    tables.sewerBaitingRequests = [{ id: 'r1', status: 'Not sent', pestsObserved: ['Other pest'], observedRodentActivity: [], otherActivity: 'Catch basin: mosquito larvae observed' }];
    await expect(sendRequestToPestec('r1', 'u1')).rejects.toThrow('treatment failure notice');
    expect(sent).toHaveLength(0);
  });

  it('leaves a larvae-only basin out of a rat request, and names a request it refuses', async () => {
    const larvae = { id: 'a2', pestsObserved: [], signsObserved: [], treatmentPoint: 'Catch basin', groupKey: 'g', location: '9 Larvae St', otherActivity: 'Catch basin: mosquito larvae observed' };
    tables.activityAreas = [{ id: 'a1', pestsObserved: ['Rats'], signsObserved: [], treatmentPoint: 'Burrow', groupKey: 'g', location: '1 Test St' }, larvae];
    tables.sewerBaitingRequests = [
      { id: 'r1', requestNumber: 'SBR-1', status: 'Not sent', pestsObserved: ['Rats'], activityArea: ['a1', 'a2'] },
      { id: 'r2', requestNumber: 'SBR-2', status: 'Not sent', pestsObserved: [], activityArea: ['a2'] },
    ];
    await sendRequestToPestec('r1', 'u1');
    expect(sent[0]!.html).toContain('Treat 1 tree well burrow');
    expect(sent[0]!.html).not.toMatch(/Larvae St|catch basin<|\d catch basin/);
    await expect(sendRequestToPestec('r2', 'u1')).rejects.toThrow('SBR-2: Baiting requests are for rats');
    expect(sent).toHaveLength(1);
  });

  it('stops a first send that asks for a catch basin, and says how to fix it', async () => {
    const basin = { id: 'a1', pestsObserved: ['Rats'], signsObserved: [], treatmentPoint: 'Catch basin', groupKey: 'g', location: '1 Test St' };
    const start = (extra: Row, area: Row = {}) => {
      tables.activityAreas = [{ ...basin, ...area }];
      tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Not sent', pestsObserved: ['Rats'], activityArea: ['a1'], createdAt: '2026-12-20T18:00:00Z', ...extra }, { id: 'r0', sentToPestecAt: '2026-12-01T18:00:00Z' }];
    };
    start({});
    await expect(sendRequestToPestec('r1', 'u1')).rejects.toThrow('SBR-1: Pestec baits sewer manholes and tree well burrows, not catch basins. Delete this request, change what to treat in Review, then send it from there.');
    start({ sourceType: 'Catch basin' }, { treatmentPoint: 'Burrow' });
    await expect(sendRequestToPestec('r1', 'u1')).rejects.toThrow('Delete this request, then make a new one.');
    expect([...sent, ...staff]).toHaveLength(0);
    // Pestec already has it, may have it, or is asked again about it. A basin sent on an earlier request isn't asked for here.
    const allowed: [Row, Row?][] = [
      [{ status: 'Sent to Pestec', needsResend: true, sentToPestecAt: '2026-12-20T18:00:00Z' }], [{ needsResend: true }], [{ previousRequestId: 'r0' }], [{}, { sewerBaitingRequests: ['r0', 'r1'] }],
    ];
    for (const [request, area] of allowed) {
      start(request, area);
      expect(await sendRequestToPestec('r1', 'u1')).toEqual({ sent: true, reason: 'sent' });
    }
    expect(sent).toHaveLength(allowed.length);
  });

  it('refuses a closed request, even one edited since it was sent', async () => {
    const request = { id: 'r1', requestNumber: 'SBR-1', status: 'Sent to Pestec', needsResend: true, pestecStatus: 'Closed', sentToPestecAt: '2026-12-20T18:00:00Z', locationOfSewer: '1 Test St', pestsObserved: ['Rats'] };
    tables.sewerBaitingRequests = [request];
    await expect(sendRequestToPestec('r1', 'u1')).rejects.toThrow('SBR-1 is closed');
    expect([...sent, ...staff]).toHaveLength(0);
    expect(request.sentToPestecAt).toBe('2026-12-20T18:00:00Z');
  });

  it('says plainly when a request was updated', async () => {
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Sent to Pestec', needsResend: true, sentToPestecAt: '2026-12-20T18:00:00Z', locationOfSewer: '1 Test St', pestsObserved: ['Rats'] }];
    await sendRequestToPestec('r1', 'u1');
    expect(sent[0]!.subject).toContain('Updated baiting request - 1 Test St');
    expect(sent[0]!.subject).not.toContain('UPDATED');
    for (const part of ['Updated baiting request</h1>', 'We updated this request.', 'Please use this email, not the earlier one.', 'For questions, reply to this email or call ']) expect(sent[0]!.html).toContain(part);
  });

  it('sends one email per location, and a retry sends only the one that failed', async () => {
    const requests = [1, 2, 3].map(n => ({ id: `r${n}`, requestNumber: `SBR-${n}`, locationOfSewer: `${n} Test St`, status: 'Not sent', pestsObserved: ['Rats'], activityArea: [] }));
    tables.sewerBaitingRequests = requests;
    failFor = '2 Test St';
    const first = await sendEach(requests as unknown as Parameters<typeof sendEach>[0], 'u1');
    expect(first.map(result => [result.requestNumber, result.sent, result.deliveryReason])).toEqual([['SBR-1', true, 'sent'], ['SBR-2', false, 'send_failed'], ['SBR-3', true, 'sent']]);
    expect(sent.map(email => email.subject)).toEqual(['Baiting request - 1 Test St', 'Baiting request - 3 Test St']);
    expect(sent[0]!.html).not.toMatch(/3 Test St|SBR-3|batch/i);
    failFor = '';
    const second = await sendEach(requests as unknown as Parameters<typeof sendEach>[0], 'u1');
    expect(second.every(result => result.sent)).toBe(true);
    expect(sent.map(email => email.subject).slice(2)).toEqual(['Baiting request - 2 Test St']);
  });
});

describe('a request that changes while its email is sending', () => {
  const request = (extra: Row = {}) => {
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Sent to Pestec', needsResend: true, pestecStatus: 'Awaiting Pestec', sentToPestecAt: '2026-12-20T18:00:00Z', lastEditedAt: '2026-12-21T18:00:00Z', pestecLinkVersion: 1, resendCount: 1, locationOfSewer: '1 Test St', pestsObserved: ['Rats'], ...extra }];
    return () => tables.sewerBaitingRequests![0]!;
  };
  beforeEach(() => { process.env.ZITE_PESTEC_LINK_SECRET = 'x'.repeat(32); });

  it('stays closed', async () => {
    const saved = request({ pestecStatus: null });
    duringSend = () => Object.assign(saved(), { pestecStatus: 'Closed', closeReason: 'Demolished' });
    expect(await sendRequestToPestec('r1', 'u1')).toMatchObject({ sent: true });
    expect(saved()).toMatchObject({ pestecStatus: 'Closed', closeReason: 'Demolished' });
    expect(saved().sentToPestecAt).not.toBe('2026-12-20T18:00:00Z');
  });
  it('keeps its link revoked, and still asks for a resend', async () => {
    const saved = request();
    duringSend = () => Object.assign(saved(), { pestecLinkVersion: 2, pestecLinkExpiresAt: null, needsResend: true });
    await sendRequestToPestec('r1', 'u1');
    expect(saved()).toMatchObject({ pestecLinkVersion: 2, pestecLinkExpiresAt: null, needsResend: true });
  });
  it('asks for a resend when it was edited, on a first send too', async () => {
    const saved = request({ status: 'Not sent', sentToPestecAt: null, needsResend: false });
    duringSend = () => Object.assign(saved(), { locationOfSewer: '2 Test St', lastEditedAt: '2026-12-25T18:00:00Z' });
    await sendRequestToPestec('r1', 'u1');
    expect(saved()).toMatchObject({ status: 'Sent to Pestec', needsResend: true });
  });
  it('is up to date when nothing changed', async () => {
    const saved = request();
    await sendRequestToPestec('r1', 'u1');
    expect(saved()).toMatchObject({ needsResend: false, pestecLinkVersion: 1, resendCount: 2 });
    expect(saved().pestecLinkExpiresAt).toBeTruthy();
  });
});

describe('a request that was emailed but could not be saved as sent', () => {
  const start = (extra: Row = {}) => { tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Not sent', resendCount: 0, lastEditedAt: '2026-12-21T18:00:00Z', locationOfSewer: '1 Test St', pestsObserved: ['Rats'], ...extra }]; };
  const saved = () => tables.sewerBaitingRequests![0]!;
  /** The database goes down once the email is out. */
  const loseTheSave = async () => {
    duringSend = () => { failedSaves = 9; };
    expect(await sendRequestToPestec('r1', 'u1')).toEqual({ sent: false, reason: 'sent_not_saved' });
    failedSaves = 0;
    duringSend = () => {};
  };
  it('is saved on the next try', async () => {
    start();
    duringSend = () => { failedSaves = 1; };
    expect(await sendRequestToPestec('r1', 'u1')).toEqual({ sent: true, reason: 'sent' });
    expect(saved()).toMatchObject({ status: 'Sent to Pestec', needsResend: false });
  });
  it('says so, asks for a resend and can’t be deleted', async () => {
    start();
    expect(isDeletableRequest(saved())).toBe(true);
    await loseTheSave();
    expect(saved()).toMatchObject({ status: 'Not sent', needsResend: true });
    expect(isDeletableRequest(saved())).toBe(false);
  });
  it('is updated by sending it again, under the same email key', async () => {
    start();
    await loseTheSave();
    expect(await sendRequestToPestec('r1', 'u1')).toEqual({ sent: true, reason: 'sent' });
    expect(saved()).toMatchObject({ status: 'Sent to Pestec', needsResend: false });
    expect(new Set(sent.map(email => email.idempotencyKey)).size).toBe(1);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.html).toBe(sent[0]!.html);
  });
  it('gets a new email key once it is edited or its link is revoked, so the change is not taken for a repeat', async () => {
    start();
    await loseTheSave();
    saved().lastEditedAt = '2026-12-22T18:00:00Z';
    await loseTheSave();
    saved().pestecLinkVersion = 2;
    await sendRequestToPestec('r1', 'u1');
    expect(new Set(sent.map(email => email.idempotencyKey)).size).toBe(3);
  });
  it('keeps Pestec’s link working after an earlier test send, and a resend repeats it', async () => {
    process.env.ZITE_PESTEC_LINK_SECRET = 'x'.repeat(32);
    start({ demoSentAt: '2026-12-20T18:00:00Z', pestecLinkVersion: 1, pestecLinkExpiresAt: new Date(Date.now() + 86_400_000).toISOString() });
    await loseTheSave();
    // The Pestec app refuses a link of another version, and any link of a request that only had a test send.
    expect(saved()).toMatchObject({ pestecLinkVersion: 2, demoSentAt: null });
    expect(isDeletableRequest(saved())).toBe(false);
    await sendRequestToPestec('r1', 'u1');
    expect(saved()).toMatchObject({ status: 'Sent to Pestec', pestecLinkVersion: 2 });
    expect(new Set(sent.map(email => email.idempotencyKey)).size).toBe(1);
    expect(sent[1]!.html).toBe(sent[0]!.html);
  });
  it('sends nothing when the database is down before the email goes', async () => {
    start();
    failedSaves = 9;
    expect(await sendRequestToPestec('r1', 'u1')).toEqual({ sent: false, reason: 'send_failed' });
    expect([...sent, ...staff]).toHaveLength(0);
  });
  it('goes back to how it was when the email is refused', async () => {
    const before = { demoSentAt: '2026-12-20T18:00:00Z', pestecLinkVersion: 3, pestecLinkExpiresAt: '2027-02-01T00:00:00Z', needsResend: false };
    process.env.ZITE_PESTEC_LINK_SECRET = 'x'.repeat(32);
    start(before);
    failFor = '1 Test St';
    expect(await sendRequestToPestec('r1', 'u1')).toEqual({ sent: false, reason: 'send_failed' });
    expect(saved()).toMatchObject({ status: 'Not sent', ...before });
    expect(isDeletableRequest(saved())).toBe(true);
  });
  it('still can’t be deleted when a resend of it is refused', async () => {
    start();
    await loseTheSave();
    failFor = '1 Test St';
    await sendRequestToPestec('r1', 'u1');
    expect(isDeletableRequest(saved())).toBe(false);
  });
});

describe('the first real send after a test', () => {
  it('gives Pestec a new link, so the one in the test email stops working', async () => {
    process.env.ZITE_PESTEC_LINK_SECRET = 'x'.repeat(32);
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Not sent', demoSentAt: '2026-12-20T18:00:00Z', pestecLinkVersion: 1, pestecLinkExpiresAt: soon, locationOfSewer: '1 Test St', pestsObserved: ['Rats'] }];
    await sendRequestToPestec('r1', 'u1');
    const saved = tables.sewerBaitingRequests[0]!;
    expect(saved).toMatchObject({ pestecLinkVersion: 2, needsResend: false });
    expect(Date.parse(String(saved.pestecLinkExpiresAt))).toBeGreaterThan(Date.now() + 100 * 86_400_000);
    expect(sent[0]!.html).toContain('v=2');
  });
});

describe('the end date of Pestec’s link', () => {
  const day = 86_400_000;
  const resendWith = async (daysLeft: number) => {
    process.env.ZITE_PESTEC_LINK_SECRET = 'x'.repeat(32);
    const expires = Math.floor((Date.now() + daysLeft * day) / 1000) * 1000;
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Sent to Pestec', needsResend: true, sentToPestecAt: '2026-12-20T18:00:00Z', pestecLinkVersion: 1, pestecLinkExpiresAt: new Date(expires).toISOString(), locationOfSewer: '1 Test St', pestsObserved: ['Rats'] }];
    await sendRequestToPestec('r1', 'u1');
    const saved = tables.sewerBaitingRequests[0]!;
    expect(saved.pestecLinkVersion).toBe(1);
    return Math.round((Date.parse(String(saved.pestecLinkExpiresAt)) - expires) / day);
  };
  it('stays the same on a resend', async () => expect(await resendWith(40)).toBe(0));
  it('moves when it would come before the new due date', async () => expect(await resendWith(5)).toBe(120));
});

describe('a second request for the same place', () => {
  const repeat = (extra: Row) => {
    tables.sewerBaitingRequests = [{ id: 'r1', sentToPestecAt: '2026-12-01T18:00:00Z' }, { id: 'r2', requestNumber: 'SBR-2', status: 'Not sent', pestsObserved: ['Rats'], createdAt: '2026-12-20T18:00:00Z', activityArea: ['a1'], ...extra }];
    tables.activityAreas = [{ id: 'a1', treatmentPoint: 'Catch basin', pestsObserved: ['Rats'], signsObserved: [], location: '100 Main St', groupKey: 'g', sewerBaitingRequests: ['r1', 'r2'] }];
    return tables.sewerBaitingRequests[1] as unknown as Parameters<typeof loadRequestedPoints>[0];
  };
  it('asks Pestec to treat the same pin again', async () => {
    expect(await loadRequestedPoints(repeat({ previousRequestId: 'r1' }))).toHaveLength(1);
    expect(await loadRequestedPoints(repeat({ previousRequestId: null }))).toHaveLength(0);
  });
  it('still counts a pin as sent before after the first request is sent again', async () => {
    const second = repeat({ previousRequestId: null });
    // First sent December 1, sent again December 24, after the second request was made.
    Object.assign(tables.sewerBaitingRequests![0]!, { sentToPestecAt: '2026-12-24T18:00:00Z', pestecLinkExpiresAt: '2027-03-31T18:00:00Z' });
    expect(await loadRequestedPoints(second)).toHaveLength(0);
  });
  it('lists the pin as a place to treat in the email', async () => {
    repeat({ previousRequestId: 'r1' });
    await sendRequestToPestec('r2', 'u1');
    expect(sent[0]!.html).toContain('Where to treat (1)');
    expect(sent[0]!.html).not.toContain('earlier request');
  });
  it('says what is different this time, only on a repeat', async () => {
    repeat({ previousRequestId: 'r1', whatSDifferent: 'Other: Tree removed' });
    await sendRequestToPestec('r2', 'u1');
    repeat({ previousRequestId: null, sourceType: 'Sewer manhole' });
    await sendRequestToPestec('r2', 'u1');
    for (const part of ['What’s different this time', 'Other: Tree removed']) {
      expect(sent[0]!.html).toContain(part);
      expect(sent[1]!.html).not.toContain(part);
    }
    expect(sent.map(email => email.subject.split(' - ')[0])).toEqual(['Repeat baiting request', 'Baiting request']);
  });
});

describe('the staff notice when a request goes to Pestec', () => {
  beforeEach(() => {
    users = [{ id: 'u1', name: 'Sam Boss', email: 'Boss@sfdph.org' }];
    tables.emailRecipients!.push({ recipientType: 'Technician emails', email: 'tech@sfdph.org' }, { recipientType: 'Always copied', email: 'copy@sfdph.org' });
    tables.activityAreas = [{ id: 'a1', pestsObserved: ['Rats'], signsObserved: [], treatmentPoint: 'Sewer manhole', groupKey: 'g', location: '1 Test St' }];
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Not sent', locationOfSewer: '1 Test St', zipCode: '94110', pestsObserved: ['Rats'], activityArea: ['a1'] }];
  });
  it('goes to the supervisor and the technician list, without Pestec’s buttons', async () => {
    await sendRequestToPestec('r1', 'u1');
    expect(sent[0]!.cc).toEqual(['copy@sfdph.org']);
    expect(staff).toHaveLength(1);
    expect(staff[0]!.to).toEqual(['boss@sfdph.org', 'tech@sfdph.org']);
    expect(staff[0]!.subject).toBe('Baiting request sent to Pestec - 1 Test St, 94110');
    for (const part of ['1 sewer manhole', 'SBR-1', 'Sam Boss', '/baiting-requests/r1', 'For staff only.']) expect(staff[0]!.html).toContain(part);
    expect(staff[0]!.html).not.toMatch(/Confirm receipt|Report treatment results|confirm=1/);
  });
  it('says when it was an update', async () => {
    Object.assign(tables.sewerBaitingRequests![0]!, { status: 'Sent to Pestec', needsResend: true, sentToPestecAt: '2026-12-20T18:00:00Z' });
    await sendRequestToPestec('r1', 'u1');
    expect(staff[0]!.subject).toBe('Updated baiting request sent to Pestec - 1 Test St, 94110');
  });
  it('is sent only to the supervisor for a test, and not at all when Pestec’s email fails', async () => {
    tables.emailRecipients![0]!.email = 'demo@sfdph.org';
    await sendRequestToPestec('r1', 'u1');
    expect(staff.map(email => [email.to, email.subject.startsWith('[Test] ')])).toEqual([[['boss@sfdph.org'], true]]);
    staff = [];
    failFor = '1 Test St';
    await sendRequestToPestec('r1', 'u1');
    expect(staff).toHaveLength(0);
  });
  it('copies nobody on a test sent to a test address', async () => {
    tables.emailRecipients![0]!.email = 'demo@sfdph.org';
    await sendRequestToPestec('r1', 'u1');
    expect(sent[0]!.to).toEqual(['demo@sfdph.org']);
    expect(sent[0]!.cc).toBeUndefined();
    // Someone sending a test treatment failure notice still gets their own copy.
    expect((await pestecAddresses()).copy('boss@sfdph.org')).toEqual(['boss@sfdph.org']);
  });
  it('takes a repeated tap on a test as one email, and a later test as a new one', async () => {
    tables.emailRecipients![0]!.email = 'demo@sfdph.org';
    await sendRequestToPestec('r1', 'u1');
    // The second tap read the request before the first one was recorded.
    const { demoSentAt } = tables.sewerBaitingRequests![0]!;
    delete tables.sewerBaitingRequests![0]!.demoSentAt;
    await new Promise(resolve => setTimeout(resolve, 3));
    await sendRequestToPestec('r1', 'u1');
    tables.sewerBaitingRequests![0]!.demoSentAt = demoSentAt;
    await sendRequestToPestec('r1', 'u1');
    for (const box of [sent, staff]) {
      const keys = box.map(email => email.idempotencyKey);
      expect(keys[0]).toBe(keys[1]!);
      expect(keys[2]).not.toBe(keys[0]!);
    }
  });
});

describe('the addresses linked to a street spot', () => {
  it('leaves out archived and merged locations', async () => {
    tables.locations = [
      { id: 'l1', locationId: 'L-1', nearbyLocations: ['l2', 'l3', 'l4'] }, { id: 'l2', address: '2 Main St' },
      { id: 'l3', address: '3 Main St', archived: true }, { id: 'l4', address: '4 Main St', mergedIntoId: 'l2' },
    ];
    expect(await loadRequestLocation({ locationRecord: ['l1'] })).toMatchObject({ nearbyAddresses: ['2 Main St'] });
  });
});

describe('opening the report form without the email', () => {
  const request = (extra: Row = {}, recipient = 'demo@inbox.mailtrap.io') => {
    tables.emailRecipients = [{ recipientType: 'Pestec', email: recipient }];
    tables.sewerBaitingRequests = [{ id: 'r1', requestNumber: 'SBR-1', status: 'Saved', ...extra }];
    return () => tables.sewerBaitingRequests![0]!;
  };
  beforeEach(() => {
    process.env.ZITE_PESTEC_LINK_SECRET = 'x'.repeat(32);
    process.env.ZITE_MAILTRAP_API_KEY = '';
    process.env.ZITE_MAILTRAP_SANDBOX_ID = '';
  });

  it('gives a signed link and marks the request as a test, with no email', async () => {
    const saved = request();
    const { url } = await openTestReportForm('r1');
    expect(url).toMatch(/\/respond\/r1\?.*sig=[0-9a-f]{64}/);
    expect(saved()).toMatchObject({ status: 'Saved', pestecLinkVersion: 1 });
    expect(saved().demoSentAt).toBeTruthy();
    expect(saved().sentToPestecAt).toBeUndefined();
    expect([...sent, ...staff]).toEqual([]);
  });
  it('gives the same link the second time', async () => {
    request();
    expect((await openTestReportForm('r1')).url).toBe((await openTestReportForm('r1')).url);
  });
  it('is refused once emails go to Pestec', async () => {
    const saved = request({}, 'crew@pestecipm.com');
    await expect(openTestReportForm('r1')).rejects.toThrow('while Pestec emails are tests');
    expect(saved().demoSentAt).toBeUndefined();
  });
  it('is refused for a request Pestec has or may have, or a closed one', async () => {
    for (const extra of [{ sentToPestecAt: '2026-12-20T18:00:00Z' }, { needsResend: true }, { pestecStatus: 'Closed' }]) {
      request(extra);
      await expect(openTestReportForm('r1')).rejects.toThrow();
    }
  });
  it.each(['emailFirstOpenedAt', 'acknowledgedAt', 'firstPestecResponseAt'])('is refused when only %s shows Pestec got the email', async field => {
    const saved = request({ [field]: '2026-12-20T18:00:00Z' });
    await expect(openTestReportForm('r1')).rejects.toThrow('may already have');
    expect(saved().demoSentAt).toBeUndefined();
  });
  it('is refused when the request says Sent to Pestec with no date', async () => {
    request({ status: 'Sent to Pestec' });
    await expect(openTestReportForm('r1')).rejects.toThrow('may already have');
  });
  it('still opens after a test report was sent on it', async () => {
    request({ demoSentAt: '2026-12-20T18:00:00Z', acknowledgedAt: '2026-12-21T18:00:00Z', firstPestecResponseAt: '2026-12-21T18:00:00Z' });
    expect((await openTestReportForm('r1')).url).toContain('/respond/r1');
  });
});
