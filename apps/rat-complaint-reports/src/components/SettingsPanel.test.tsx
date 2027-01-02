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

const { SettingsPanel } = await import('./SettingsPanel');

type Contact = { id: string; type: string; email: string };
const page = ({ supervisor = true, contacts = [], supervisors = [{ id: 's-1', email: 'lead@sfdph.org', name: 'Lead' }], loaded = true }: { supervisor?: boolean; contacts?: Contact[]; supervisors?: unknown[]; loaded?: boolean } = {}) => {
  const client = new QueryClient();
  client.setQueryData(['supervisors', 'me'], { isSupervisor: supervisor });
  if (loaded) client.setQueryData(['emailRecipients', 'dph'], contacts);
  client.setQueryData(['supervisors', 'list'], supervisors);
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(SettingsPanel)));
  const text = (part: string) => part.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    html,
    text: text(html),
    card: html.slice(html.indexOf('id="emails"')).split('</section>')[0]!,
    row: (id: string) => html.slice(html.indexOf(`id="${id}"`)).split('</article>')[0]!,
    headings: [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map(match => text(match[1]!)),
  };
};
const buttons = (html: string) => [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map(match => match[1]!);

describe('who gets which email, in Settings', () => {
  test('is one card with a row for each list', () => {
    const { card, headings } = page();
    expect(headings).toEqual(['My profile', 'Who gets which email', 'Supervisors']);
    expect([...card.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map(match => match[1])).toEqual(['Test address', 'Mosquito alerts', 'Technician emails']);
  });

  test('shows no email box until someone asks for one', () => {
    const { html, card } = page();
    expect(html).not.toContain('type="email"');
    expect(buttons(card)).toEqual(expect.arrayContaining(['Add a test address', 'Add to Mosquito alerts', 'Add to Technician emails']));
    expect(buttons(html)).toContain('Add a supervisor');
  });

  test('changes the one test address, and never offers to remove it', () => {
    const { row } = page({ contacts: [{ id: 'd-1', type: 'Pestec replies', email: 'one@sfdph.org' }, { id: 'd-2', type: 'Mosquito alerts', email: 'two@sfdph.org' }] });
    expect(row('pestec-replies')).toContain('one@sfdph.org');
    expect(buttons(row('pestec-replies'))).toContain('Change the test address');
    expect(buttons(row('pestec-replies'))).not.toContain('Remove one@sfdph.org');
    expect(buttons(row('mosquito-alerts'))).toContain('Remove two@sfdph.org');
  });

  test('waits for the saved test address before offering to change it', () => {
    expect(page({ loaded: false }).row('pestec-replies')).not.toContain('Add a test address');
  });

  test('says what happens when a list is empty', () => {
    const { text } = page();
    expect(text).toContain('While test mode is on, emails go to the Mailtrap test inbox');
    expect(text).toContain('Alerts go only to supervisors and the Technician emails list');
  });

  test('has nothing to change for a technician', () => {
    const { html, card } = page({ supervisor: false, contacts: [{ id: 'd-1', type: 'Mosquito alerts', email: 'two@sfdph.org' }] });
    expect(card).toContain('two@sfdph.org');
    expect(buttons(html).filter(name => /^(Add|Change|Remove)/.test(name))).toEqual([]);
  });
});
