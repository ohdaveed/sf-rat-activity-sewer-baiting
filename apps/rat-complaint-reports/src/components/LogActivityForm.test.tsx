import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as actualRouter from '@tanstack/react-router';
import type { ComplaintSummary } from '../lib/reports.types';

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
const drawer = fileURLToPath(new URL('./PendingSyncDrawer.tsx', import.meta.url));
const drawerNames = [...readFileSync(drawer, 'utf8').matchAll(/^export (?:const|function) (\w+)/gm)].map(match => match[1]!);
mock.module(drawer, () => ({
  ...Object.fromEntries(drawerNames.map(name => [name, () => null])),
  useOfflineSync: () => ({ isOnline: true, enqueueActivityArea: async () => 'sent', sendNow: async () => undefined }),
}));

const { LogActivityForm } = await import('./LogActivityForm');

const complaint = { id: 'c-1', complaintId: 'C-1', address: '100 Example St', crossStreet: '', zipCode: '94103', locationType: '', facilityName: '', locationRecordId: '', status: 'Open', latitude: 37.75, longitude: -122.41 } as unknown as ComplaintSummary;
const page = (over: Partial<ComplaintSummary> = {}) => renderToStaticMarkup(createElement(
  QueryClientProvider, { client: new QueryClient() },
  createElement(LogActivityForm, { complaint: { ...complaint, ...over }, backLabel: 'Back to complaint', onCancel: () => {}, onDone: () => {} }),
));
const generalPage = () => renderToStaticMarkup(createElement(
  QueryClientProvider, { client: new QueryClient() },
  createElement(LogActivityForm, { backLabel: 'Back', onCancel: () => {}, onDone: () => {} }),
));
const times = (html: string, words: string) => html.split(words).length - 1;

describe('Log activity from a complaint', () => {
  test('says the address and the Complaint ID once, in the Location card', () => {
    const html = page();
    expect(times(html, '100 Example St')).toBe(1);
    expect(times(html, 'C-1')).toBe(1);
    expect(html.indexOf('100 Example St')).toBeGreaterThan(html.indexOf('id="complaint-place"'));
  });

  test('offers location-first and photo-first starts for general activity', () => {
    const html = generalPage();
    expect(html).toContain('Use my location');
    expect(html).toContain('Upload photo first');
    expect(html).toContain('Take photo first');
    expect(html).toContain('A photo with San Francisco GPS details can place the pin');
  });

  test('keeps them under the title when the complaint has no pin, because there is no Location card', () => {
    const html = page({ latitude: null, longitude: null });
    expect(html).toContain('Complaint C-1 · 100 Example St.');
    expect(html).not.toContain('id="complaint-place"');
  });
});
