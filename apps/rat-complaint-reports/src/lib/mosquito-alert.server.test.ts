/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Builds the real alert with a pretend mailbox. Nothing leaves this file.
type Sent = { to: string[]; subject: string; html: string };
let sent: Sent[] = [];
let list: Array<{ email: string; recipientType: string }> = [];
let supervisors: Array<{ email: string }> = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: Sent) => { sent.push(email); return { success: true }; } } }));
mock.module('zitejs/db', () => ({ zite: { sql: async () => ({ rows: [] }), activityAreas: { update: async () => ({}) }, emailRecipients: { findAll: async ({ filters }: { filters: { recipientType: string } }) => ({ records: list.filter(row => row.recipientType === filters.recipientType) }) }, supervisors: { findAll: async () => ({ records: supervisors }) } } }));
const { sendTechnicianMosquitoAlert } = await import('./baiting.server');

type Args = Parameters<typeof sendTechnicianMosquitoAlert>[0];
const found: NonNullable<Args['found']> = { mosquitoReportType: 'Field visit', mosquitoStandingWater: 'Yes', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Egg raft', 'Larvae', 'Pupae'], mosquitoLevel: 'High', pesticide: 'FourStar Briquet, 1 briquet; CocoBear Oil, 2 fl oz' };
const args: Args = {
  requestId: '11111111-1111-4111-8111-111111111111', requestNumber: '', found, repeats: [], exactSpot: 'SW corner', location: '100 Test St', crossStreet: 'Sample Ave', zipCode: '94110',
  latitude: 37.75, longitude: -122.42, dateObserved: '2026-12-10', observedAt: '2026-12-10T18:30:00.000Z', appliedAt: '2026-12-10T18:45:00.000Z', requesterName: 'Test Technician', photos: [],
};
const words = (html: string) => html.replace(/<br>/g, ' / ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const send = async (change: Partial<Args> = {}) => {
  expect(await sendTechnicianMosquitoAlert({ ...args, ...change })).toBe(true);
  return { ...sent[0]!, text: words(sent[0]!.html) };
};

beforeEach(() => { sent = []; list = [{ email: 'team@example.com', recipientType: 'Mosquito alerts' }]; supervisors = []; });

describe('the mosquito alert to staff', () => {
  it('says the level, the pesticide and what happens next before anything is opened', async () => {
    const { subject, text, html } = await send();
    expect(subject).toBe('Catch basin mosquito report (High) - 100 Test St - pesticide applied');
    for (const part of ['Egg raft, larvae, and pupae found in a catch basin', 'Mosquito activity in a catch basin at 100 Test St, Southwest corner', 'High level', 'A supervisor needs to follow up on this report.', 'Standing Water In Catch basin', 'Date Observed Dec 10, 2026, 10:30 AM', 'Pesticide Applied FourStar Briquet, 1 briquet / CocoBear Oil, 2 fl oz / Applied Dec 10, 2026, 10:45 AM', 'Reported By Test Technician', 'You get this email because', 'View this report']) expect(text).toContain(part);
    expect(html).toContain(`https://4zm1c9duzo.zite.so/mosquito-reports?report=${args.requestId}`);
    // The app's only available destination for this saved report is the PUR Log.
    expect(html).not.toContain('zite.so/review#treatment-failures');
    expect(html.indexOf('/mosquito-reports?report=')).toBeGreaterThan(0);
    expect(html).toContain('role="presentation"');
    // The staff app needs a sign-in, so a mail app could not load a picture from it.
    expect(html).not.toContain('<img');
    expect(text).toContain('Open in Google Maps');
    expect(text).not.toContain('Action needed');
    expect(text).not.toContain('Notes');
    // Once in the title, once in Where.
    expect(text.split('100 Test St')).toHaveLength(3);
  });
  it('goes to the alerts list, every supervisor and the technician list, once each', async () => {
    supervisors = [{ email: 'Boss@example.com' }, { email: 'team@example.com' }];
    list.push({ email: 'tech@example.com', recipientType: 'Technician emails' });
    await send();
    expect(sent[0]!.to).toEqual(['team@example.com', 'boss@example.com', 'tech@example.com']);
  });
  it('uses pesticide wording rather than saying Pestec has treated the basin', async () => {
    const { subject, text } = await send();
    expect(`${subject} ${text}`).toContain('pesticide applied');
    expect(`${subject} ${text}`).not.toMatch(/\btreated\b/i);
  });
  it('is only for information when no failure is waiting', async () => {
    const { subject, text, html } = await send({ found: { ...found, mosquitoLifeStage: ['Adults'], pesticide: '' } });
    expect(subject).toBe('Catch basin mosquito report (High) - 100 Test St');
    expect(text).toContain('for your information');
    expect(text).not.toContain('Review');
    expect(text).toContain('Pesticide Applied None');
    expect(text).not.toContain('Action needed');
    expect(html).not.toContain('bgcolor="#f9e3a3"');
  });
  it('asks for action when larvae are waiting for a supervisor and no pesticide went down', async () => {
    const { subject, text, html } = await send({ found: { ...found, pesticide: '' } });
    expect(subject).toBe('Catch basin mosquito report (High) - 100 Test St - action needed');
    expect(text).toContain('Action needed: A supervisor needs to follow up on this report.');
    expect(html).toContain('bgcolor="#f9e3a3"');
  });
  it('marks backdated reports and shows when no photos are attached', async () => {
    const { text } = await send({ found: { ...found, mosquitoReportType: 'Backdated report' } });
    expect(text).toMatch(/Backdated Entry \/ Received \w+/);
    expect(text).toContain('Photos None');
  });
  it('still works for the older form, which says only that a catch basin had larvae', async () => {
    const { subject, text, html } = await send({ found: { mosquitoReportType: '', mosquitoStandingWater: '', standingWaterSource: '', mosquitoLifeStage: [], mosquitoLevel: '', pesticide: '' } });
    expect(subject).toBe('Catch basin mosquito report - 100 Test St - action needed');
    expect(text).toContain('Larvae found in a catch basin');
    expect(text).toContain('A supervisor needs to follow up on this report.');
    expect(html).not.toContain('?report=');
  });
  it('names a repeat, and escapes what people type', async () => {
    const { subject, html } = await send({ repeats: ['SW corner: 2 findings'], location: '<b>1</b>', found: { ...found, pesticide: '<i>x</i>, 1 g' } });
    expect(subject).toContain('Catch basin mosquito report (High)');
    expect(html).toContain('Repeat catch basin — Southwest corner: 2 findings');
    expect(html).toContain('Repeat mosquito activity in a catch basin');
    expect(html).not.toContain('<b>1</b>');
    expect(html).not.toContain('<i>x</i>');
  });
});
