import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as actualRouter from '@tanstack/react-router';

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

const { LocationDetail } = await import('./LocationDetail');

const visit = { id: 'i-1', date: '2026-12-20', at: '', technicianName: 'Ana Morales', externalNumber: '', canNumber: false, activity: [] };
const complaint = { id: 'c-1', complaintId: 'C-1', address: '100 Example St', unitNumber: '', dateReceived: '', status: 'Open', archived: false };
const request = { id: 'r-1', requestNumber: 'SBR-1', status: 'Not sent', sentAt: '', pestecStatus: '', visits: [] };

const page = (kind: 'Property' | 'Street spot', over: Record<string, unknown> = {}) => {
  const client = new QueryClient();
  client.setQueryData(['locations', 'detail', 'l-1'], {
    location: { id: 'l-1', locationId: 'L-1', address: '100 Example St', type: 'Street/Sidewalk', kind, crossStreet: '', zipCode: '', blockLot: '', latitude: null, longitude: null },
    complaints: [], related: [], inspections: [], requests: [], linked: [], nearby: [], suggested: [], otherNearbyAddresses: '',
    archived: false, canEdit: true, isSupervisor: false, userId: 'u-1', ...over,
  });
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(LocationDetail, { id: 'l-1' })));
  return {
    headings: [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map(match => match[1]!.replace(/<[^>]+>/g, '').trim()),
    text: html.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
  };
};

describe('the empty parts of a location', () => {
  test('are one line, with no heading each', () => {
    const { headings, text } = page('Property');
    expect(headings).toEqual([]);
    expect(text).toContain('No complaints, visits or baiting requests yet.');
  });

  test('on a street include the nearby addresses, and say how to add them to someone who can', () => {
    expect(page('Street spot').text).toContain('No nearby addresses, related complaints, visits or baiting requests yet. Use Edit location to add addresses.');
    expect(page('Street spot', { canEdit: false }).text).not.toContain('Use Edit location to add');
  });

  test('leave the parts that have something as they were', () => {
    const { headings, text } = page('Property', { inspections: [visit] });
    expect(headings).toEqual(['Visits (1)']);
    expect(text).toContain('No complaints or baiting requests yet.');
  });

  test('are not mentioned when nothing is empty', () => {
    const { headings, text } = page('Property', { inspections: [visit], complaints: [complaint], requests: [request] });
    expect(headings).toEqual(['Complaints (1)', 'Visits (1)', 'Baiting requests (1)']);
    expect(text).not.toContain(' yet.');
  });
});
