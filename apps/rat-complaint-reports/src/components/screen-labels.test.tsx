import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as actualRouter from '@tanstack/react-router';
import type { AwaitingRow, PestecDashboard } from '../lib/pestec-dashboard.types';

mock.module('@tanstack/react-router', () => ({
  ...actualRouter,
  Link: ({ children, className }: { children?: ReactNode; className?: string }) => createElement('a', { href: '#', className }, children),
  useBlocker: () => ({ status: 'idle' }),
  useRouteContext: () => ({ user: { id: 'u-1', name: 'Ana Morales', email: 'ana@example.org' } }),
}));

// Nothing here calls the server, so each server call is an empty function. Swapping these files, and not `zitejs/start`,
// matters: other test files swap that one for a smaller version, which stays for the rest of the run.
const lib = fileURLToPath(new URL('../lib', import.meta.url));
for (const file of readdirSync(lib).filter(name => name.endsWith('.functions.ts'))) {
  const names = [...readFileSync(join(lib, file), 'utf8').matchAll(/^export const (\w+)/gm)].map(match => match[1]!);
  mock.module(join(lib, file), () => Object.fromEntries(names.map(name => [name, async () => undefined])));
}

const { PestecDashboardView } = await import('./PestecDashboard');
const { QueuePestecBadges } = await import('./queue-pestec-badges');
const { ComplaintIntake } = await import('./ComplaintIntake');
const { BatchPdfIntakeQueue } = await import('./BatchPdfIntakeQueue');
const { ComplaintsCsvImportView } = await import('./ComplaintsCsvImport');
const { AreaHistory } = await import('./AreaHistory');

const noop = () => {};

function render(element: ReactElement, cached: Array<[string[], unknown]> = []) {
  const client = new QueryClient();
  for (const [key, value] of cached) client.setQueryData(key, value);
  return renderToStaticMarkup(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

/** File pickers a screen reader or the Tab key can reach that have no name of their own. */
const unnamedPickers = (html: string) =>
  [...html.matchAll(/<input[^>]*type="file"[^>]*>/g)]
    .map(match => match[0])
    .filter(input => !/aria-label="[^"]+"/.test(input) && !/class="hidden"/.test(input));

const LATE: AwaitingRow = {
  requestId: 'r-1', requestNumber: 'BR-1', complaintRecordId: '', complaintId: '', zipCode: '94103', locationOfSewer: '100 Sample St',
  sentDay: '2026-12-01', dueBy: '2026-12-15', daysWaiting: 20, acknowledged: false, overdue: true, acknowledgementLate: true,
};
const totals = { visits: 0, unsentVisits: 0, unsentRatedVisits: 0, locations: 0, rated: 0, heavy: 0, obstructed: 0, missingHardware: 0, sewerProblems: 0, mosquito: 0 };
const response = { due: 0, withinTarget: 0, unanswered: 0, medianDays: null };
const DASHBOARD: PestecDashboard = {
  range: { days: 90, from: '2026-10-01', to: '2026-12-28', prevFrom: '2026-07-01', prevTo: '2026-09-30' },
  hasAnyData: true, current: totals, previous: totals, response: { current: response, previous: response, weeks: [] },
  baitBy: 'week', baitWeeks: [], awaiting: [LATE], unfinished: [], review: [], findings: [], products: [], truncated: false,
};

describe('controls inside other controls', () => {
  // A browser closes the outer button at the inner one, so the page it builds no longer matches what React sent.
  test('the late count on the Awaiting Pestec tab is text, not a second button', () => {
    const html = render(<PestecDashboardView data={DASHBOARD} range={90} tab="awaiting" onRangeChange={noop} onTabChange={noop} />);
    const tab = /<button[^>]*role="tab"[^>]*>Awaiting Pestec.*?<\/button>/.exec(html)?.[0] ?? '';
    expect(tab).toContain('1 late');
    expect(tab.match(/<button/g)).toHaveLength(1);
  });

  test('Pestec badges inside a complaint card link are text', () => {
    const html = render(<QueuePestecBadges pestec={{ state: 'Overdue', baited: false, unreviewed: 2, needsAttention: true }} plain />);
    expect(html).toContain('Overdue');
    expect(html).toContain('2 to review');
    expect(html).not.toContain('<button');
  });
});

describe('file pickers', () => {
  test('New complaint names its file picker', () => {
    const html = render(<ComplaintIntake initialDate="2026-12-28" onBack={noop} onCreated={noop} onComplaintsCreated={noop} />);
    expect(html).toContain('type="file"');
    expect(unnamedPickers(html)).toEqual([]);
  });

  test('the batch upload leaves only its named buttons to reach', () => {
    const html = render(<BatchPdfIntakeQueue staff={[]} currentUser={{ id: 'u-1', name: 'Ana Morales', email: 'ana@example.org' }} onBack={noop} />);
    expect(html).toContain('type="file"');
    expect(unnamedPickers(html)).toEqual([]);
  });

  test('the complaint import leaves only its named button to reach', () => {
    const html = render(
      <ComplaintsCsvImportView context={{ currentUserId: 'u-1', currentUserName: 'Ana Morales', currentUserEmail: 'ana@example.org', isSupervisor: false, staff: [], existingComplaintIds: [] }} />,
    );
    expect(html).toContain('type="file"');
    expect(unnamedPickers(html)).toEqual([]);
  });
});

test('the Area history map is a named region', () => {
  const html = render(<AreaHistory center={null} feet={500} show={[]} sort="newest" onChange={noop} />, [[['supervisors', 'me'], { isSupervisor: true }]]);
  expect(/<div[^>]*aria-label="Map of the area"[^>]*>/.exec(html)?.[0]).toContain('role="region"');
});


const { TreatmentSitesDashboard, SiteDetail } = await import('./TreatmentSitesDashboard');
const SITE = { id:'test-site', description:'100 Main Street, NW corner', reference:'TS:test', type:'Catch basin', status:'Provisional', externalId:'', latitude:37.77, longitude:-122.42, accuracy:null, verifiedAt:'', fingerprint:'test', activities:1, treatments:0, requests:0, recentRatDays:1, openFailures:0, latestDay:'2026-12-29', reasons:[] };
const SITES = {sites:[SITE],review:[],pairs:[],asOf:'2026-12-29'};
describe('treatment site screens',()=>{
  test('hides even cached site information from a non-supervisor',()=>{
    const html=render(<TreatmentSitesDashboard/>,[[['supervisors','me'],{isSupervisor:false}],[['treatment-sites','dashboard'],SITES]]);
    expect(html).toContain('Only supervisors can view treatment sites');
    expect(html).not.toContain(SITE.description);
  });
  test('has named search, identity and map controls for supervisors',()=>{
    const html=render(<TreatmentSitesDashboard/>,[[['supervisors','me'],{isSupervisor:true}],[['treatment-sites','dashboard'],SITES]]);
    expect(html).toContain('Find a site');expect(html).toContain('Identity');expect(html).toContain('Site type');expect(html).toContain('Site display');
    expect(html).toMatch(/<div[^>]*role="tablist"[^>]*aria-label="Treatment site sections"/);
    expect(html).toContain('role="group" aria-label="Site display"');
    expect(html).toContain(SITE.description);
  });
  test('verification does not begin with a confirmed answer',()=>{
    const html=render(<SiteDetail site={SITE} onVerify={noop} verifying={false} error="" onReset={noop}/>,[[['treatment-sites','timeline',SITE.id],[]]]);
    expect(html).toContain('I confirmed this is one physical treatment site');
    expect(html.match(/<button[^>]*role="checkbox"[^>]*>/)?.[0]).toContain('aria-checked="false"');
    expect(html.match(/<button[^>]*disabled[^>]*>Verify site<\/button>/)?.[0]).toContain('Verify site');
  });
});

const {SiteFollowUps}=await import('./SiteFollowUps');
const assignments={supervisor:true,today:'2026-12-30',rows:[],sites:[{id:'site',name:'Site',type:'Catch basin',structureId:'',status:'Verified'}],staff:[{id:'tech',name:'Technician'}]};
describe('follow-up screens',()=>{
  test('supervisors can assign but a technician cannot see the assignment form',()=>{
    const supervisor=render(<SiteFollowUps initialSite="site"/>,[[['site-follow-ups'],assignments]]);
    expect(supervisor).toContain('New follow-up');expect(supervisor).toContain('Choose priority');
    expect(supervisor.match(/<button[^>]*role="checkbox"[^>]*>/)?.[0]).toContain('aria-checked="false"');
    const tech=render(<SiteFollowUps initialSite="site"/>,[[['site-follow-ups'],{...assignments,supervisor:false,sites:[],staff:[]}]]);
    expect(tech).toContain('My follow-ups');expect(tech).not.toContain('New follow-up');expect(tech).not.toContain('Assign a follow-up');
  });
});
