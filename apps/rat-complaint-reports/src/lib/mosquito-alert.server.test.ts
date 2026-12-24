/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Builds the real alert with a pretend mailbox. Nothing leaves this file.
type Sent = { to: string[]; subject: string; html: string };
let sent: Sent[] = [];
let list: Array<{ email: string }> = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async (email: Sent) => { sent.push(email); return { success: true }; } } }));
mock.module('zitejs/db', () => ({ zite: { sql: async () => ({ rows: [] }), emailRecipients: { findAll: async () => ({ records: list }) } } }));
const { sendTechnicianMosquitoAlert } = await import('./baiting.server');

type Args = Parameters<typeof sendTechnicianMosquitoAlert>[0];
const found: NonNullable<Args['found']> = { mosquitoReportType: 'Field visit', mosquitoStandingWater: 'Yes', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Egg raft', 'Larvae', 'Pupae'], mosquitoLevel: 'High', pesticide: 'FourStar Briquet, 1 briquet; CocoBear Oil, 2 fl oz' };
const args: Args = {
  requestId: '11111111-1111-4111-8111-111111111111', requestNumber: '', found, repeats: [], exactSpot: 'SW corner', location: '100 Test St', crossStreet: 'Sample Ave', zipCode: '94110',
  latitude: 37.75, longitude: -122.42, dateObserved: '2026-12-10', requesterName: 'Test Technician', requesterEmail: 'tech@example.com', photos: [],
};
const words = (html: string) => html.replace(/<br>/g, ' / ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const send = async (change: Partial<Args> = {}) => {
  expect(await sendTechnicianMosquitoAlert({ ...args, ...change })).toBe(true);
  return { ...sent[0]!, text: words(sent[0]!.html) };
};

beforeEach(() => { sent = []; list = [{ email: 'team@example.com' }]; });

describe('the mosquito alert to staff', () => {
  it('says the level, the pesticide and what happens next before anything is opened', async () => {
    const { subject, text, html } = await send();
    expect(subject).toEndWith('Mosquito activity (High): 100 Test St, pesticide applied');
    for (const part of ['Egg raft, larvae, and pupae found in a catch basin', 'Mosquito Activity in Catch Basin at 100 Test St, Southwest corner', 'High level', 'waiting in Review for a supervisor', 'Standing Water In Catch basin', 'Pesticide Applied FourStar Briquet, 1 briquet / CocoBear Oil, 2 fl oz', 'Reported By Test Technician', 'Mosquito alerts list', 'View this report']) expect(text).toContain(part);
    expect(html).toContain(`/mosquito-reports?report=${args.requestId}`);
    // Once in the title, once in Where.
    expect(text.split('100 Test St')).toHaveLength(3);
  });
  it('never calls it treated, because Pestec does the treating', async () => {
    const { subject, text } = await send();
    expect(`${subject} ${text}`).not.toMatch(/\btreated\b/i);
  });
  it('is only for information when no failure is waiting', async () => {
    const { subject, text } = await send({ found: { ...found, mosquitoLifeStage: ['Adults'], pesticide: '' } });
    expect(subject).toEndWith(', no pesticide applied');
    expect(text).toContain('for your information');
    expect(text).not.toContain('Review');
    expect(text).not.toContain('Pesticide applied:');
  });
  it('says when a backdated report came in, and leaves out photos when there are none', async () => {
    const { text } = await send({ found: { ...found, mosquitoReportType: 'Backdated report' } });
    expect(text).toMatch(/Backdated report \/ Received \w+/);
    expect(text).not.toContain('Photos');
  });
  it('still works for the older form, which says only that a catch basin had larvae', async () => {
    const { subject, text, html } = await send({ found: { mosquitoReportType: '', mosquitoStandingWater: '', standingWaterSource: '', mosquitoLifeStage: [], mosquitoLevel: '', pesticide: '' } });
    expect(subject).toEndWith('Mosquito activity: 100 Test St');
    expect(text).toContain('Larvae found in a catch basin');
    expect(text).toContain('waiting in Review');
    expect(html).not.toContain('?report=');
  });
  it('names a repeat, and escapes what people type', async () => {
    const { subject, html } = await send({ repeats: ['SW corner: 2 findings'], location: '<b>1</b>', found: { ...found, pesticide: '<i>x</i>, 1 g' } });
    expect(subject).toContain('Repeat mosquito activity (High)');
    expect(html).toContain('Repeat catch basin — Southwest corner: 2 findings');
    expect(html).toContain('Repeat Mosquito Activity in Catch Basin');
    expect(html).not.toContain('<b>1</b>');
    expect(html).not.toContain('<i>x</i>');
  });
});
