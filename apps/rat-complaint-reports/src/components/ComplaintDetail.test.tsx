import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as actualRouter from '@tanstack/react-router';
import type { ActivityView, RequestView } from '../lib/reports.types';

mock.module('@tanstack/react-router', () => ({
  ...actualRouter,
  Link: ({ children, className }: { children?: ReactNode; className?: string }) => createElement('a', { href: '#', className }, children),
  useRouter: () => ({}),
  useRouteContext: () => ({ user: { id: 'u-1', name: 'Ana Morales', email: 'ana@example.org' } }),
}));

// As in screen-labels.test.tsx: nothing here calls the server, so each server call is an empty function.
const lib = fileURLToPath(new URL('../lib', import.meta.url));
for (const file of readdirSync(lib).filter(name => name.endsWith('.functions.ts'))) {
  const names = [...readFileSync(join(lib, file), 'utf8').matchAll(/^export const (\w+)/gm)].map(match => match[1]!);
  mock.module(join(lib, file), () => Object.fromEntries(names.map(name => [name, async () => undefined])));
}

// What is still on the phone comes from the browser's storage, which a server render doesn't have. The whole file is
// swapped because it needs `zitejs/start`, and other test files swap that one for a smaller version.
let onPhone: unknown[] = [];
const drawer = fileURLToPath(new URL('./PendingSyncDrawer.tsx', import.meta.url));
const drawerNames = [...readFileSync(drawer, 'utf8').matchAll(/^export (?:const|function) (\w+)/gm)].map(match => match[1]!);
mock.module(drawer, () => ({
  ...Object.fromEntries(drawerNames.map(name => [name, () => null])),
  useOfflineSync: () => ({ isOnline: true, savesToDevice: true, saveNote: async () => 'sent', setDrawerOpen: () => {}, pendingForComplaint: () => onPhone }),
}));

const { ComplaintDetail } = await import('./ComplaintDetail');
const { complaintDetailQuery } = await import('../lib/queries');

const area = (over: Partial<ActivityView> = {}): ActivityView => ({
  id: 'a-1', pests: ['Rats'], pestDetails: [], otherPestsOnly: false, location: 'Activity spot', crossStreet: '', locationType: '', zipCode: '',
  latitude: null, longitude: null, details: '', signsObserved: ['Droppings'], signLevels: {}, activityLevel: 'High', photos: [], createdAt: '',
  loggedAt: '', noActivityObserved: false, treatmentPoint: 'Catch basin', exactSpot: '', editCount: 0, state: 'unsent', coveredBy: null, ...over,
});
const request = { id: 'r-1', requestNumber: 'BR-0001', locationOfSewer: 'Request spot', status: 'Not sent', pestsObserved: ['Rats'], observedRodentActivity: [], signLevels: {}, photosOrMaps: [], pestecVisits: [], dateActivityObserved: '2026-12-20', sentToPestecAt: '', demoSentAt: '', needsResend: false, pestecStatus: '' } as unknown as RequestView;

type Page = { areas?: ActivityView[]; requests?: RequestView[]; archived?: boolean; supervisor?: boolean; phone?: unknown[] };
const draw = ({ areas = [], requests = [], archived = false, supervisor = false, phone = [] }: Page) => {
  onPhone = phone;
  const client = new QueryClient();
  client.setQueryData(complaintDetailQuery('c-1').queryKey, {
    capped: { notes: false, activity: false, requests: false }, location: null, notes: [], activityAreas: areas, requests,
    access: { canEdit: true, canArchive: supervisor, isSupervisor: supervisor },
    complaint: { id: 'c-1', complaintId: 'C-1', address: '100 Example St', crossStreet: '', zipCode: '', complaintType: 'Animals and Pests / Rats', assignedInspector: [], status: 'Open', dateReceived: '', dateAssigned: '', dateClosed: '', latitude: 37.75, longitude: -122.41, geocodeStatus: 'Mapped', sourceDocuments: [], complaintDetails: 'Rats', archived },
  } as never);
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(ComplaintDetail, { id: 'c-1', onEdit: () => {}, onInspect: () => {}, onArchived: () => {} })));
};
/** The activity and baiting request part of the page, as text. The header and the phone bar are left out. */
const page = (state: Page) => {
  const html = draw(state);
  const from = html.indexOf('id="technician-activity"');
  const parts = html.slice(from).split('id="baiting-requests"');
  const text = (part = '') => part.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replaceAll('&#x27;', "'");
  return { activity: text(parts[0]!.split('</section>')[0]), requests: parts[1] === undefined ? null : text(parts[1]!.split('</section>')[0]) };
};

describe('activity and baiting requests on a complaint', () => {
  test('asks for activity only when nothing is logged', () => {
    const empty = page({});
    expect(empty.activity).toContain('No activity logged yet');
    expect(empty.activity).toContain('Log activity');
    expect(empty.requests).toBeNull();
  });

  test('says logged activity waits for a supervisor, and does not ask for it again', () => {
    const logged = page({ areas: [area()] });
    expect(logged.activity).toContain('Activity spot');
    expect(logged.requests).toContain('Waiting for a supervisor to send this to Pestec');
    expect(logged.activity + logged.requests).not.toContain('Log activity');
    expect(logged.activity + logged.requests).not.toContain('Log the activity you find');
  });

  test('shows the activity before its requests', () => {
    const both = page({ areas: [area({ state: 'sent' })], requests: [request] });
    expect(both.activity).toContain('Activity spot');
    expect(both.activity).not.toContain('BR-0001');
    expect(both.requests).toContain('BR-0001');
    expect(both.requests).not.toContain('Waiting for a supervisor');
  });

  test('does not ask for activity when a request already has it', () => {
    const older = page({ requests: [request] });
    expect(older.activity).toContain('No activity logged on this complaint');
    expect(older.activity).not.toContain('Log activity');
    expect(older.requests).toContain('BR-0001');
  });

  test('does not ask for activity that is saved on this phone', () => {
    const waiting = page({ phone: [{ kind: 'activity', submissionKey: 'k-1', summary: 'Rats at the corner', status: 'pending', files: [], createdAt: Date.now() }] });
    expect(waiting.activity).toContain('1 offline report waiting to sync');
    expect(waiting.activity).not.toContain('Log activity');
    expect(waiting.activity).not.toContain('No activity logged yet');
  });

  test('offers Check and send only for activity that goes to Pestec', () => {
    expect(page({ supervisor: true, areas: [area()] }).activity).toContain('Check and send');
    expect(page({ supervisor: true, areas: [area({ pests: ['Cockroaches'], otherPestsOnly: true, treatmentPoint: '' })] }).activity).not.toContain('Check and send');
  });
});

describe('the place of a complaint', () => {
  test('is one card, with the location and its map', () => {
    const html = draw({ areas: [area({ latitude: 37.751, longitude: -122.411 })] });
    expect(html).not.toContain('Location map');
    const card = html.slice(html.indexOf('aria-labelledby="complaint-location"')).split('</section>')[0]!;
    expect(card).toContain('Needs a location');
    expect(card).toContain('Open in Google Maps');
    expect(card.match(/<h[23]/g)).toHaveLength(1);
  });

  test('the map key names only what is on the map', () => {
    const key = (areas: ActivityView[]) => draw({ areas }).split('data-map-key')[1]!.split('</ul>')[0]!.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/^[^>]*>/, '').trim();
    expect(key([])).toBe('Complaint');
    expect(key([area({ latitude: 37.751, longitude: -122.411 }), area({ id: 'a-2', latitude: 37.752, longitude: -122.412 })])).toBe('Complaint Activity (2)');
  });
});
