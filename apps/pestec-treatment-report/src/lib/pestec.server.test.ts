/// <reference types="bun-types/test" />
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real saving code against a pretend database and mailbox. Nothing leaves this file.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let sent: Array<{ to: string[]; cc?: string[]; subject: string; html: string; idempotencyKey: string }> = [];
let usersDown = false;
let mailDown = false;
let placesDown = false;

const matches = (row: Row, filters: Row = {}) => Object.entries(filters).every(([key, value]) => (typeof value === 'object' ? true : ([row[key]].flat() as unknown[]).includes(value)));
const table = (name: string) => {
  const rows = () => (tables[name] ??= []);
  return {
    findOne: async ({ id, filters }: { id?: string; filters?: Row }) => structuredClone(rows().find(row => (id ? row.id === id : matches(row, filters)))),
    findAll: async ({ filters }: { filters?: Row } = {}) => ({ records: structuredClone(rows().filter(row => matches(row, filters))) }),
    bulkCreate: async ({ records, matchOn }: { records: Row[]; matchOn: string[] }) => ({
      records: records.map(record => {
        if (placesDown && name === 'pestecTreatmentLocations') throw new Error('database is down');
        const found = rows().find(row => matchOn.every(key => row[key] === record[key]));
        if (found) return Object.assign(found, record);
        const made = { id: crypto.randomUUID(), ...record };
        rows().push(made);
        return made;
      }),
    }),
    update: async ({ id, record }: { id: string; record: Row }) => Object.assign(rows().find(row => row.id === id) ?? {}, record),
    delete: async ({ id }: { id: string }) => { tables[name] = rows().filter(row => row.id !== id); },
  };
};
const zite = new Proxy({} as Row, { get: (_, name: string) => (name === 'auth' ? { findAllUsers: async ({ filters }: { filters: { id: string } }) => { if (usersDown) throw new Error('staff list is down'); return { records: tables.users?.filter(user => user.id === filters.id) ?? [] }; } } : table(name)) });
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }

mock.module('zitejs/db', () => ({ zite }));
mock.module('zitejs/start', () => ({ ZiteError }));
const fakeEmail = () => ({ Email: { send: async (email: (typeof sent)[number]) => { if (mailDown) throw new Error('mail is down'); sent.push(email); return { success: true }; } } });
mock.module('zitejs/email', fakeEmail);
// The shared sender is a staff app file, so in tests its 'zitejs/email' is the staff app's copy.
mock.module('../../../rat-complaint-reports/.zite/integrations/email', fakeEmail);
const { signPestecLink } = await import('../../../rat-complaint-reports/src/lib/pestec-link.server');
const { checkLink, listRequestSpots, loadRequestLocation, loadSentVisits, recordLinkOpened, recordPestecVisit, toPublicRequest, updatePestecTreatmentVisit } = await import('./pestec.server');
const { emptyLocation } = await import('./pestec-form');

type Request = Parameters<typeof recordPestecVisit>[0]['request'];
const request = () => tables.sewerBaitingRequests![0] as unknown as Request;
const visits = () => tables.pestecTreatmentVisits ?? [];
const places = () => tables.pestecTreatmentLocations ?? [];
const place = (extra: Row = {}) => ({ ...emptyLocation(), structureType: 'Catch basin', location: '100 Main St', treated: 'Not baited', standingWater: 'No', notes: 'Access was blocked', ...extra });
const report = (visit: Row = {}, ...cards: Row[]) => ({ visit: { visitType: 'Pulse baiting', dateResponded: '2026-12-20', pestecTechnician: 'Test Tech', overallNotes: '', photos: [], ...visit }, locations: cards.length ? cards : [place()] });
const larvae = { standingWater: 'Yes', mosquitoesSeen: 'Larvae', mosquitoLevel: 'High' };
const send = (submission: unknown, submissionKey = 'key-1') => recordPestecVisit({ request: request(), submission, submissionKey, source: 'Link form' });
const correct = (submission: unknown) => updatePestecTreatmentVisit({ request: request(), visitId: String(visits()[0]!.id), submission });
const timeOf = (value: unknown) => new Date(String(value)).getTime();
const alerted = async (result: ReturnType<typeof correct>) => { const saved = await result; return 'conflict' in saved ? 'conflict' : saved.mosquitoAlert; };
const subjects = () => sent.map(email => email.subject);

beforeEach(() => {
  sent = [];
  mailDown = false;
  placesDown = false;
  usersDown = false;
  tables = { sewerBaitingRequests: [{ id: 'r1', requestNumber: 'SBR-1', locationOfSewer: '50 Request St', zipCode: '94110', createdAt: '2026-12-10T18:00:00Z', sentToPestecAt: '2026-12-22T18:00:00Z', complaint: ['c1'] }] };
});

describe('the link in a test email', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved } as typeof process.env; });
  const check = async (fields: Row, recipient: string) => {
    const secret = 'x'.repeat(32);
    Object.assign(process.env, { ZITE_PESTEC_LINK_SECRET: secret, ZITE_MAILTRAP_API_KEY: '' });
    Object.assign(tables.sewerBaitingRequests![0]!, fields);
    tables.emailRecipients = [{ recipientType: 'Pestec', email: recipient }];
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const result = await checkLink({ requestId: 'r1', v: 1, exp, sig: await signPestecLink(secret, 'r1', 1, exp) });
    return result.ok ? 'ok' : result.reason;
  };
  const testOnly = { sentToPestecAt: null, demoSentAt: '2026-12-20T18:00:00Z' };
  it('works only while emails are tests', async () => {
    expect(await check(testOnly, 'tester@sfdph.org')).toBe('ok');
    expect(await check(testOnly, 'crew@pestecipm.com')).toBe('expired');
  });
  it('is no reason to refuse a request Pestec was really sent', async () => {
    expect(await check({ demoSentAt: '2026-12-20T18:00:00Z' }, 'crew@pestecipm.com')).toBe('ok');
    // Emailed, but the app could not save that.
    expect(await check({ sentToPestecAt: null, demoSentAt: null }, 'crew@pestecipm.com')).toBe('ok');
  });
});

describe('a correction to a sent visit', () => {
  it('links a verified bait product without creating a staff PUR application; removes a stale link after a correction', async () => {
    tables.pesticideProducts = [{ id: 'catalog1', productName: 'Bait A', recordedRegistrationNumber: '123-45', recordedUnit: 'Blocks', productCategory: 'Rodenticide', catalogStatus: 'Verified' }];
    const card = place({ treated: 'Baited', baitProduct: 'Bait A', baitPlaced: 2, baitUnit: 'Blocks', baitEaten: 'None eaten', baitConsumed: 0 });
    await send(report({}, card));
    expect(places()[0]).toMatchObject({ baitProduct: 'Bait A', baitPlaced: 2, baitProductRecord: ['catalog1'] });
    expect(places()[0]?.recordedRegistrationNumber).toBeUndefined();
    expect(tables.pesticideApplications ?? []).toHaveLength(0);
    await correct(report({}, place()));
    expect(places()[0]).toMatchObject({ baitProduct: null, baitProductRecord: [] });
  });

  it('keeps the invoice’s ounces for each piece when Pestec fixes a count', async () => {
    const card = (baitPlaced: number, baitUnit = 'Each') => place({ treated: 'Baited', baitProduct: 'Bait A', baitPlaced, baitUnit, baitEaten: 'None eaten', baitConsumed: 0 });
    await send(report({}, card(6)));
    expect(places()[0]!.undilutedQtyOz).toBeUndefined();
    // As the invoice import files it: its own row key, and the ounces.
    Object.assign(places()[0]!, { rowKey: 'key-1:abcd:0', undilutedQtyOz: 1.6932 });
    await correct(report({}, card(12)));
    expect(places()).toHaveLength(1);
    expect(places()[0]).toMatchObject({ baitPlaced: 12, baitUnit: 'Each', undilutedQtyOz: 3.3864 });
    await correct(report({}, { ...card(12), baitProduct: 'Bait B' }));
    expect(places()[0]).toMatchObject({ baitProduct: 'Bait B', undilutedQtyOz: null });
    Object.assign(places()[0]!, { baitProduct: 'Bait A', undilutedQtyOz: 3.3864 });
    await correct(report({}, card(12, 'oz')));
    expect(places()[0]).toMatchObject({ baitUnit: 'oz', undilutedQtyOz: null });
    // Each and Blocks are the same pieces.
    Object.assign(places()[0]!, { baitUnit: 'Each', undilutedQtyOz: 3.3864 });
    await correct(report({}, card(12, 'Blocks')));
    expect(places()[0]).toMatchObject({ baitUnit: 'Blocks', undilutedQtyOz: 3.3864 });
    // Once no piece has a weight, a new count gets a blank, never the old 0.
    await correct(report({}, card(0)));
    expect(places()[0]).toMatchObject({ baitPlaced: 0, undilutedQtyOz: 0 });
    await correct(report({}, card(6)));
    expect(places()[0]).toMatchObject({ baitPlaced: 6, undilutedQtyOz: null });
  });

  it('puts the visit back on the review list and tells staff', async () => {
    await send(report());
    Object.assign(visits()[0]!, { reviewStatus: 'Reviewed', reviewedBy: ['u1'], reviewedAt: '2026-12-21T00:00:00Z' });
    await correct(report({ pestecTechnician: 'Other Tech' }));
    expect(visits()).toHaveLength(1);
    expect(visits()[0]).toMatchObject({ pestecTechnician: 'Other Tech', reviewStatus: 'New', reviewedBy: null, reviewedAt: null, submissionKey: 'key-1' });
    expect(subjects()).toEqual(['Pestec pulse baiting report - 50 Request St, 94110', 'Updated Pestec pulse baiting report - 50 Request St, 94110']);
    expect(new Set(sent.map(email => email.idempotencyKey)).size).toBe(2);
  });

  it('uses the request number in the subject only when there is no address', async () => {
    Object.assign(tables.sewerBaitingRequests![0]!, { locationOfSewer: '', zipCode: '94110' });
    await send(report());
    expect(subjects()).toEqual(['Pestec pulse baiting report - SBR-1']);
  });

  it('stays quiet when nothing changed', async () => {
    await send(report({}, place({ latitude: 37.76, longitude: -122.42 })));
    visits()[0]!.reviewStatus = 'Reviewed';
    await correct(report({}, place({ latitude: 37.76, longitude: -122.42 })));
    expect(sent).toHaveLength(1);
    expect(visits()[0]!.reviewStatus).toBe('Reviewed');
  });

  it('keeps "Needs follow-up", which is already on the staff list', async () => {
    await send(report());
    visits()[0]!.reviewStatus = 'Needs follow-up';
    await correct(report({ overallNotes: 'more' }));
    expect(visits()[0]!.reviewStatus).toBe('Needs follow-up');
  });

  it('sends the mosquito alert for new mosquitoes only, and says so only when it was sent', async () => {
    await send(report());
    expect(await alerted(correct(report({}, place(larvae))))).toBe(true);
    expect(subjects().filter(subject => subject.startsWith('Mosquito'))).toHaveLength(1);
    expect(await alerted(correct(report({ overallNotes: 'typo' }, place(larvae))))).toBe(true);
    expect(subjects().filter(subject => subject.startsWith('Mosquito'))).toHaveLength(1);
    await correct(report({}, place(larvae), place({ ...larvae, location: '200 Main St' })));
    expect(subjects().filter(subject => subject.startsWith('Mosquito'))).toHaveLength(2);
    mailDown = true;
    expect(await alerted(correct(report({}, place({ ...larvae, mosquitoLevel: 'Low' }))))).toBe(false);
  });

  it('emails staff on the next try when the mail service was down', async () => {
    await send(report());
    mailDown = true;
    await correct(report({}, place(larvae)));
    mailDown = false;
    await correct(report({}, place(larvae)));
    // The two emails go out together, in either order.
    expect(subjects().sort()).toEqual(['Mosquito activity reported by Pestec - 50 Request St, 94110', 'Pestec pulse baiting report - 50 Request St, 94110', 'Updated Pestec pulse baiting report - 50 Request St, 94110']);
  });

  it('removes a place Pestec took out', async () => {
    await send(report({}, place(), place({ location: '200 Main St' })));
    await correct(report({}, place({ location: '200 Main St' })));
    expect(places().map(row => row.location)).toEqual(['200 Main St']);
  });

  it('asks before replacing a change someone else made meanwhile', async () => {
    await send(report());
    const basedOn = '2026-12-20T10:00:00Z';
    visits()[0]!.lastEditedAt = '2026-12-20T11:00:00Z';
    const late = { request: request(), visitId: String(visits()[0]!.id), submission: report({ overallNotes: 'mine' }) };
    expect(await updatePestecTreatmentVisit({ ...late, basedOn })).toHaveProperty('conflict');
    expect(visits()[0]!.overallNotes).toBeNull();
    // Same moment written another way is not a change, and leaving it out replaces the visit.
    expect(await updatePestecTreatmentVisit({ ...late, basedOn: '2026-12-20T11:00:00.000Z' })).not.toHaveProperty('conflict');
    await updatePestecTreatmentVisit({ ...late, submission: report({ overallNotes: 'anyway' }) });
    expect(visits()[0]!.overallNotes).toBe('anyway');
  });

  it('can be sent again after stopping halfway', async () => {
    await send(report());
    const late = { request: request(), visitId: String(visits()[0]!.id), submission: report({ overallNotes: 'fixed' }, place(larvae)), basedOn: String(visits()[0]!.lastEditedAt) };
    placesDown = true;
    await expect(updatePestecTreatmentVisit(late)).rejects.toThrow('database is down');
    placesDown = false;
    expect(await updatePestecTreatmentVisit(late)).toHaveProperty('mosquitoAlert', true);
    expect(places()[0]!.mosquitoesSeen).toBe('Larvae');
  });

  it('is not undone by an old retry while email is down, and its email still goes out as an update', async () => {
    const first = report({}, place(), place({ location: '200 Main St' }));
    mailDown = true;
    await send(first);
    await new Promise(resolve => setTimeout(resolve, 2));
    await correct(report());
    expect(await send(first)).toHaveProperty('conflict');
    expect(places()).toHaveLength(1);
    mailDown = false;
    await send(report());
    expect(subjects()).toEqual(['Updated Pestec pulse baiting report - 50 Request St, 94110']);
    expect(sent[0]!.idempotencyKey).not.toBe(`pestec-summary-${visits()[0]!.id}`);
  });

  it('refuses a visit from another request', async () => {
    await send(report());
    visits()[0]!.baitingRequest = ['r2'];
    await expect(correct(report())).rejects.toThrow('another request');
  });
});

describe('sending the same report again', () => {
  it('saves it once and emails once', async () => {
    await send(report());
    await send(report());
    expect([visits().length, places().length, sent.length]).toEqual([1, 1, 1]);
  });

  it('never replaces a saved visit when the answers differ: nothing is saved and Pestec is asked', async () => {
    await send(report({}, place(), place({ location: '200 Main St' })));
    expect(await send(report({ dateResponded: '2026-12-21' }, place({ location: '300 Main St' })))).toEqual({ conflict: true, visitId: String(visits()[0]!.id), visitDate: '2026-12-20' });
    expect(visits()[0]!.dateResponded).toBe('2026-12-20');
    expect(places().map(row => row.location)).toEqual(['100 Main St', '200 Main St']);
    expect(sent).toHaveLength(1);
    // The other choice on the page: the same answers as a separate visit.
    await send(report({ dateResponded: '2026-12-21' }), 'key-2');
    expect(visits()).toHaveLength(2);
  });

  it('cannot undo a later correction', async () => {
    await send(report({ pestecTechnician: 'Wrong' }));
    await correct(report({ pestecTechnician: 'Right' }));
    expect(await send(report({ pestecTechnician: 'Wrong' }))).toHaveProperty('conflict');
    expect(visits()[0]!.pestecTechnician).toBe('Right');
  });

  it('finishes a first try that stopped before the places were saved', async () => {
    await send(report());
    tables.pestecTreatmentLocations = [];
    Object.assign(visits()[0]!, { summaryEmailedAt: null });
    tables.sewerBaitingRequests![0]!.lastPestecVisitAt = '2026-12-11T00:00:00Z';
    await send(report());
    expect(places()).toHaveLength(1);
    expect(timeOf(tables.sewerBaitingRequests![0]!.lastPestecVisitAt)).toBe(timeOf(visits()[0]!.submittedAt));
  });
});

describe('rules checked on the server', () => {
  it('takes a visit made before a re-send, but not before DPH made the request', async () => {
    await send(report({ dateResponded: '2026-12-15' }));
    expect(visits()).toHaveLength(1);
    await expect(send(report({ dateResponded: '2026-12-09' }), 'key-2')).rejects.toThrow('2026-12-10');
  });

  it('clears answers a burrow or an unbaited place cannot have', async () => {
    await send(report({}, place({ ...larvae, structureType: 'Burrow', baitProduct: 'X', baitPlaced: 3, baitUnit: 'Blocks' })));
    expect(places()[0]).toMatchObject({ mosquitoesSeen: null, mosquitoLevel: null, standingWater: null, baitProduct: null, baitPlaced: null });
    expect(subjects()).toHaveLength(1);
  });

  it('gives Pestec their sent visits without DPH\'s review of them', async () => {
    await send(report());
    Object.assign(visits()[0]!, { reviewStatus: 'Needs follow-up', reviewedBy: ['u1'], reviewedAt: '2026-12-21T00:00:00Z', mosquitoAlertSentAt: '2026-12-21T01:00:00Z' });
    const [shown] = await loadSentVisits('r1');
    expect(shown).toMatchObject({ pestecTechnician: 'Test Tech', submissionKey: 'key-1', locations: [{ location: '100 Main St' }] });
    expect(Object.keys(shown!).sort()).toEqual(['dateResponded', 'id', 'lastEditedAt', 'locations', 'overallNotes', 'pestecTechnician', 'photos', 'submissionKey', 'submittedAt', 'visitType']);
  });

  it('tells Pestec a request is closed, without the reason', () => {
    Object.assign(tables.sewerBaitingRequests![0]!, { pestecStatus: 'Closed', closeReason: 'Private reason' });
    const shown = toPublicRequest(request());
    expect(shown.closed).toBe(true);
    expect(JSON.stringify(shown)).not.toContain('Private reason');
  });
});

describe('a second request for the same place', () => {
  const repeat = (extra: Row) => {
    tables.sewerBaitingRequests = [{ id: 'r1', sentToPestecAt: '2026-12-01T18:00:00Z' }, { id: 'r2', createdAt: '2026-12-20T18:00:00Z', activityArea: ['a1'], ...extra }];
    tables.activityAreas = [{ id: 'a1', treatmentPoint: 'Catch basin', pestsObserved: ['Rats'], signsObserved: [], location: '100 Main St', dateObserved: '2026-11-30', sewerBaitingRequests: ['r1', 'r2'] }];
    return tables.sewerBaitingRequests[1] as unknown as Request;
  };
  it('gives a repeat request a card for the same pin', async () => {
    expect((await listRequestSpots(repeat({ previousRequestId: 'r1' })))[0]!.sentBefore).toBe(false);
    expect((await listRequestSpots(repeat({ previousRequestId: null })))[0]!.sentBefore).toBe(true);
    // Sent again after this request was made. The link still shows it first went on December 1.
    const resent = repeat({ previousRequestId: null });
    Object.assign(tables.sewerBaitingRequests![0]!, { sentToPestecAt: '2026-12-24T18:00:00Z', pestecLinkExpiresAt: '2027-03-31T18:00:00Z' });
    expect((await listRequestSpots(resent))[0]!.sentBefore).toBe(true);
  });
  it('shows what is different, and never the message or the close reason', () => {
    const shown = toPublicRequest(repeat({ previousRequestId: 'r1', whatSDifferent: 'Other: Tree removed', additionalInformation: 'STAFF NOTE', closeReason: 'CLOSE REASON' }));
    expect(shown.whatsDifferent).toBe('Other: Tree removed');
    expect(JSON.stringify(shown)).not.toMatch(/STAFF NOTE|CLOSE REASON/);
  });
});

describe('the linked addresses Pestec sees', () => {
  it('leaves out archived and merged locations', async () => {
    tables.locations = [
      { id: 'l1', locationId: 'L-1', nearbyLocations: ['l2', 'l3', 'l4'] }, { id: 'l2', address: '2 Main St' },
      { id: 'l3', address: '3 Main St', archived: true }, { id: 'l4', address: '4 Main St', mergedIntoId: 'l2' },
    ];
    expect((await loadRequestLocation({ locationRecord: ['l1'] } as unknown as Request)).nearbyAddresses).toEqual(['2 Main St']);
  });
});

describe('the note on each complaint', () => {
  const notes = () => (tables.complaintNotes ?? []).map(note => [note.complaint, note.submissionKey]);
  beforeEach(() => {
    tables.complaints = [{ id: 'c1' }, { id: 'c2' }, { id: 'c3', archived: true }];
    tables.sewerBaitingRequests![0]!.complaint = ['c1', 'c2', 'c3'];
  });
  it('goes on every complaint on the request that is not archived', async () => {
    await send(report());
    expect(notes()).toEqual([[['c1'], 'pestec-key-1'], [['c2'], 'pestec-key-1-c2']]);
    // A retry adds nothing.
    await send(report());
    expect(notes()).toHaveLength(2);
    await correct(report({ pestecTechnician: 'Other Tech' }));
    expect(notes()).toHaveLength(4);
  });
  it('is not repeated when an older report is sent again', async () => {
    await send(report());
    // Before every complaint got one, only the first did.
    tables.complaintNotes = tables.complaintNotes!.slice(0, 1);
    await send(report());
    expect(notes()).toHaveLength(2);
  });
});

describe('who gets a copy of the report', () => {
  const summary = () => sent[0]!;
  beforeEach(() => {
    const pin = (id: string, by: string, on: string[]) => ({ id, addedBy: [by], pestsObserved: ['Rats'], signsObserved: [], sewerBaitingRequests: on });
    tables.users = ['boss', 'tech', 'earlier'].map(id => ({ id, email: `${id}@SFDPH.org` }));
    tables.emailRecipients = [{ recipientType: 'Pestec replies', email: 'replies@sfdph.org' }];
    tables.activityAreas = [pin('a1', 'tech', ['r1']), pin('a2', 'tech', ['r1']), pin('a3', 'earlier', ['r0', 'r1'])];
    Object.assign(tables.sewerBaitingRequests![0]!, { requestedBy: ['boss'], activityArea: ['a1', 'a2', 'a3'] });
    tables.sewerBaitingRequests!.push({ id: 'r0', sentToPestecAt: '2026-12-01T18:00:00Z' });
  });
  it('copies the sender and each technician once', async () => {
    await send(report());
    expect(summary().cc?.sort()).toEqual(['boss@sfdph.org', 'tech@sfdph.org']);
  });
  it('leaves out anyone the report already goes to', async () => {
    tables.emailRecipients![0]!.email = 'tech@sfdph.org';
    await send(report());
    expect(summary().cc).toEqual(['boss@sfdph.org']);
  });
  it('still sends the report when staff cannot be looked up', async () => {
    usersDown = true;
    await send(report());
    expect(summary().to).toEqual(['replies@sfdph.org']);
    expect(summary().cc).toBeUndefined();
  });
});

describe('the staff who are told', () => {
  beforeEach(() => {
    tables.users = [{ id: 'boss', email: 'Boss@sfdph.org' }];
    tables.emailRecipients = [
      { recipientType: 'Pestec replies', email: 'replies@sfdph.org' }, { recipientType: 'Mosquito alerts', email: 'bugs@sfdph.org' },
      { recipientType: 'Technician emails', email: 'Tech@sfdph.org' }, { recipientType: 'Technician emails', email: 'boss@sfdph.org' },
    ];
    Object.assign(tables.sewerBaitingRequests![0]!, { requestedBy: ['boss'] });
  });
  it('tells the supervisor and the technician list once, when Pestec confirms receipt', async () => {
    await recordLinkOpened(request(), false);
    expect(sent).toHaveLength(0);
    expect(await recordLinkOpened(request(), true)).toEqual({ acknowledged: true });
    await recordLinkOpened(request(), true);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toEqual(['boss@sfdph.org', 'tech@sfdph.org']);
    expect(sent[0]!.subject).toBe('Pestec confirmed receipt - 50 Request St, 94110');
    for (const part of ['SBR-1', 'https://4zm1c9duzo.zite.so/baiting-requests/r1', 'Jan 21, 2027']) expect(sent[0]!.html).toContain(part);
    expect(sent[0]!.html).not.toContain('confirm=1');
  });
  it('confirms receipt even when the email fails', async () => {
    mailDown = true;
    expect(await recordLinkOpened(request(), true)).toEqual({ acknowledged: true });
    expect(tables.sewerBaitingRequests![0]!.acknowledgedAt).toBeTruthy();
  });
  it('keeps a confirmed test request away from the technician list', async () => {
    tables.sewerBaitingRequests![0]!.sentToPestecAt = null;
    await recordLinkOpened(request(), true);
    expect(sent[0]!.to).toEqual(['boss@sfdph.org']);
    expect(sent[0]!.subject).toStartWith('[Test] ');
  });
  it('copies the technician list on Pestec’s report, and tells everyone about mosquitoes', async () => {
    await send(report({}, place(larvae)));
    const mosquito = sent.find(email => email.subject.startsWith('Mosquito'))!;
    const summary = sent.find(email => email.subject.startsWith('Pestec'))!;
    expect(summary.cc?.sort()).toEqual(['boss@sfdph.org', 'tech@sfdph.org']);
    expect([...mosquito.to].sort()).toEqual(['boss@sfdph.org', 'bugs@sfdph.org', 'tech@sfdph.org']);
  });
});
