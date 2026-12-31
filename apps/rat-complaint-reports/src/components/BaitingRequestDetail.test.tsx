import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as actualRouter from '@tanstack/react-router';
import { Badge } from '@project/components/ui/badge';
import type { BaitingRequestDetail, BaitingRequestListRow } from '../lib/baiting.types';
import type { PestecVisitView } from '../lib/reports.types';

mock.module('@tanstack/react-router', () => ({
  ...actualRouter,
  Link: ({ children, className }: { children?: ReactNode; className?: string }) => createElement('a', { href: '#', className }, children),
  useRouteContext: () => ({ user: { id: 'u-1', name: 'Ana Morales', email: 'ana@example.org' } }),
}));

// As in screen-labels.test.tsx: nothing here calls the server, so each server call is an empty function.
const lib = fileURLToPath(new URL('../lib', import.meta.url));
for (const file of readdirSync(lib).filter(name => name.endsWith('.functions.ts'))) {
  const names = [...readFileSync(join(lib, file), 'utf8').matchAll(/^export const (\w+)/gm)].map(match => match[1]!);
  mock.module(join(lib, file), () => Object.fromEntries(names.map(name => [name, async () => undefined])));
}

const { BaitingRequestDetailView } = await import('./BaitingRequestDetail');
const { requestStatusLine } = await import('../lib/baiting-logic');
const { formatDay } = await import('../lib/dates');
const { addDays, PESTEC_RESPONSE_TARGET_DAYS, sfDayOf } = await import('../lib/pestec-timing');

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const visit = (treated: string): PestecVisitView => ({
  id: 'v-1', requestId: 'r-1', visitType: '', dateResponded: daysAgo(1).slice(0, 10), pestecTechnician: '', overallNotes: '', photos: [],
  source: '', reviewStatus: '', reviewedAt: '', submittedAt: '', reviewNote: '', mosquitoAlertSentAt: '',
  locations: [{
    id: 'l-1', location: 'Tree well 1', structureType: 'Tree well', structureId: '', pucId: '', latitude: null, longitude: null, treated,
    baitProduct: '', baitPlaced: null, baitConsumed: null, baitUnit: '', undilutedOz: null, baitEaten: '', evidence: [], obstructed: false,
    obstructionTypes: [], obstructionNotes: '', missingHardware: [], hardwareReplaced: false, standingWater: '', mosquitoesSeen: '',
    mosquitoLevel: '', photos: [], notes: '', sortOrder: 0,
  }],
});

type State = {
  status?: string; pestecStatus?: string; sentToPestecAt?: string; demoSentAt?: string; acknowledgedAt?: string;
  needsResend?: boolean; linkRevoked?: boolean; mosquitoLarvaeInCatchBasin?: boolean; visits?: PestecVisitView[];
};
const sent = (days: number, more: State = {}): State => ({ status: 'Sent to Pestec', sentToPestecAt: daysAgo(days), acknowledgedAt: daysAgo(days), ...more });

/** Every state the Requests list can show, with the words it shows: text first, then pills. */
const STATES: Array<[string, State, string[]]> = [
  ['not sent', {}, ['Not sent']],
  ['test send', { demoSentAt: daysAgo(1) }, ['Not sent', 'Test send']],
  ['test send with a test report', { demoSentAt: daysAgo(1), pestecStatus: 'Could not treat', visits: [visit('Not baited')] }, ['Not sent', 'Test send', 'Could not treat']],
  ['saved as sent with no send time', { status: 'Sent to Pestec' }, ['Sent to Pestec']],
  ['waiting', sent(0, { acknowledgedAt: '' }), ['Awaiting Pestec']],
  ['queued', sent(0), ['Queued with Pestec']],
  ['not confirmed', sent(10, { acknowledgedAt: '' }), ['Awaiting Pestec', 'Not confirmed']],
  ['overdue', sent(40), ['Awaiting Pestec', 'Overdue']],
  ['not finished', sent(3, { pestecStatus: 'Responded', visits: [visit('Not baited')] }), ['Not finished']],
  ['partly treated', sent(3, { pestecStatus: 'Responded', visits: [visit('Baited'), visit('Not baited')] }), ['Partly treated']],
  ['could not treat', sent(3, { pestecStatus: 'Could not treat', visits: [visit('Not baited')] }), ['Could not treat']],
  ['finished', sent(3, { pestecStatus: 'Treated', visits: [visit('Baited')] }), ['Treated']],
  ['closed', sent(40, { pestecStatus: 'Closed' }), ['Closed']],
  ['edited', sent(1, { needsResend: true }), ['Update pending', 'Edited: resend']],
  ['edited and overdue', sent(40, { needsResend: true }), ['Update pending', 'Edited: resend', 'Overdue']],
  ['link revoked', sent(1, { linkRevoked: true, needsResend: true }), ['Update pending', 'No link: resend']],
  ['may be sent', { needsResend: true }, ['Update pending', 'May be sent: resend']],
  ['edited and overdue, with larvae', sent(40, { needsResend: true, mosquitoLarvaeInCatchBasin: true }), ['Update pending', 'Edited: resend', 'Overdue']],
  ['test send, not finished, with larvae', { demoSentAt: daysAgo(1), pestecStatus: 'Responded', mosquitoLarvaeInCatchBasin: true, visits: [visit('Not baited')] }, ['Not sent', 'Test send', 'Not finished']],
  ['edited, part done, with larvae', sent(3, { needsResend: true, pestecStatus: 'Responded', mosquitoLarvaeInCatchBasin: true, visits: [visit('Not baited')] }), ['Edited: resend', 'Not finished']],
];

function build(state: State) {
  const shared = {
    status: state.status ?? 'Not sent',
    pestecStatus: state.pestecStatus ?? '',
    sentToPestecAt: state.sentToPestecAt ?? '',
    demoSentAt: state.demoSentAt ?? '',
    needsResend: state.needsResend ?? false,
    pestecLinkExpiresAt: state.sentToPestecAt && !state.linkRevoked ? new Date(Date.now() + 86_400_000 * 30).toISOString() : '',
    mosquitoLarvaeInCatchBasin: state.mosquitoLarvaeInCatchBasin ?? false,
  };
  const pestecVisits = state.visits ?? [];
  const detail = {
    ...shared, id: 'r-1', requestNumber: 'SB-1', locationOfSewer: 'Test corner', crossStreet: '', zipCode: '', dateActivityObserved: '2026-12-01',
    requestedByName: 'Ana Morales', activityLevel: '', activity: [], observedRodentActivity: [], signLevels: {}, pestsObserved: [],
    otherActivity: '', treeWellsWithActivity: 0, catchBasinsWithActivity: 0, foodAndGarbageSources: '', harborageSitesObserved: '',
    additionalInformation: '', photosOrMaps: [], latitude: null, longitude: null, acknowledgedAt: state.acknowledgedAt ?? '',
    emailFirstOpenedAt: '', firstPestecResponseAt: '', lastPestecVisitAt: '', closeReason: '', complaintId: '', complaintRecordId: '',
    canManage: false, canSend: false, nextRequest: null, pestecVisits, supporting: [], supportedBy: [], sourceRequest: null,
  } as unknown as BaitingRequestDetail;
  // The list's row for the same request, as baiting.server.ts builds it: no timing words of its own here.
  const day = (value: string) => value.slice(0, 10);
  const age = shared.sentToPestecAt ? Math.round((Date.now() - Date.parse(shared.sentToPestecAt)) / 86_400_000) : 0;
  const waiting = !pestecVisits.length && shared.pestecStatus !== 'Closed' && Boolean(day(shared.sentToPestecAt));
  const row = {
    ...shared,
    baited: pestecVisits.some(item => item.locations.some(place => place.treated === 'Baited')),
    acknowledged: Boolean(state.acknowledgedAt),
    acknowledgementLate: waiting && !state.acknowledgedAt && age >= 10,
    overdue: waiting && age > PESTEC_RESPONSE_TARGET_DAYS,
  } as unknown as BaitingRequestListRow;
  return { detail, row };
}

const page = (detail: BaitingRequestDetail) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><BaitingRequestDetailView detail={detail} onDeleted={() => {}} /></QueryClientProvider>,
);
const header = (detail: BaitingRequestDetail) => {
  const html = page(detail);
  return html.slice(html.indexOf('<header'), html.indexOf('</header>'));
};

describe('the status at the top of a baiting request', () => {
  test.each(STATES)('%s reads as it does in the Requests list', (_name, state, words) => {
    const { detail, row } = build(state);
    const { text, pills } = requestStatusLine(row);
    const list = [...text, ...pills].filter(badge => badge.label !== 'Mosquito larvae');
    expect(list.map(badge => badge.label)).toEqual(words);
    // Same words, same tones, same order.
    const drawn = list.map(badge => renderToStaticMarkup(<Badge tone={badge.tone}>{badge.label}</Badge>)).join('');
    const top = header(detail);
    expect(top).toContain(drawn);
    expect(top.match(/data-badge="pill"/g)?.length ?? 0).toBeLessThanOrEqual(2);
    // The larvae badge keeps its own words here, in the tone the list gives it.
    const larvae = [...text, ...pills].find(badge => badge.label === 'Mosquito larvae');
    if (larvae) {
      const open = renderToStaticMarkup(<Badge tone={larvae.tone}>x</Badge>).split('>x')[0]!.split('><')[0]!;
      const before = top.slice(0, top.indexOf('Mosquito larvae in catch basin'));
      expect(before.slice(before.lastIndexOf('<span data-badge'))).toStartWith(open);
    }
  });
});

describe('a problem on a baiting request', () => {
  const times = (html: string, words: string) => html.split(words).length - 1;
  const show = (state: State) => page(build(state).detail);

  test('edited since it was sent: the banner says it, and the delivery card does not say it again', () => {
    const html = show(sent(1, { needsResend: true }));
    expect(times(html, 'Edited since last sent')).toBe(1);
    expect(times(html, 'Pestec still has the earlier version')).toBe(1);
  });

  test('link revoked, or not known to be sent: said once, in the banner', () => {
    const revoked = show(sent(1, { linkRevoked: true, needsResend: true }));
    expect(times(revoked, 'Pestec has no working link')).toBe(1);
    expect(revoked).not.toContain('Pestec doesn’t have a working link');
    expect(times(show({ needsResend: true }), 'Pestec may already have this')).toBe(1);
  });

  test('not confirmed: a pill at the top and the date tile', () => {
    expect(times(show(sent(10, { acknowledgedAt: '' })), 'Not confirmed')).toBe(2);
  });

  test('overdue: a pill at the top and the date tile, which keeps the due date', () => {
    const state = sent(40);
    const html = show(state);
    expect(times(html, 'Overdue')).toBe(2);
    expect(html).toContain(`Overdue, was due ${formatDay(addDays(sfDayOf(state.sentToPestecAt!), PESTEC_RESPONSE_TARGET_DAYS))}`);
  });

  test('what Pestec reported is said once at the top', () => {
    expect(times(show(sent(3, { pestecStatus: 'Could not treat', visits: [visit('Not baited')] })), 'Could not treat')).toBe(1);
  });
});

describe('the Pestec part of a baiting request', () => {
  const words = (html: string) => html.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const headings = (html: string) => [...html.matchAll(/<h[23][^>]*>(.*?)<\/h[23]>/g)].map(match => words(match[1]!).trim());

  test('has one heading, and comes before the request details', () => {
    const found = headings(page(build(sent(1)).detail));
    expect(found.filter(heading => heading.includes('Pestec'))).toEqual(['Pestec']);
    expect(found.indexOf('Pestec')).toBeLessThan(found.indexOf('Request details'));
    expect(found.indexOf('Request details')).toBeLessThan(found.indexOf('Map pin'));
  });

  test('says when it was sent once, in the date tile, with how many times', () => {
    const state = sent(1);
    const html = (resendCount: number) => words(page({ ...build(state).detail, resendCount }));
    const day = formatDay(sfDayOf(state.sentToPestecAt!));
    expect(html(1)).toContain(`Sent ${day} Opened`);
    expect(html(1)).not.toContain('Last sent');
    expect(html(3)).toContain(`Last sent ${day} (3 sends) Opened`);
    expect(html(3).split('Last sent').length - 1).toBe(1);
  });

  test('says it is not sent once: in words, or in the test address line', () => {
    expect(words(page(build({}).detail))).toContain('Not sent to Pestec yet.');
    const tried = words(page(build({ demoSentAt: daysAgo(1) }).detail));
    expect(tried).toContain('Not sent to Pestec.');
    expect(tried).not.toContain('Not sent to Pestec yet.');
  });
});
