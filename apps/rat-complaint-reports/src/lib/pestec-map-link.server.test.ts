/// <reference types="bun-types/test" />
import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';

type Row = Record<string, unknown>;
let rows: Row[] = [];
mock.module('zitejs/db', () => ({
  zite: {
    pestecOptions: {
      findAll: async ({ filters }: { filters: Row }) => ({ records: rows.filter(row => Object.entries(filters).every(([key, value]) => row[key] === value)) }),
      create: async ({ record }: { record: Row }) => { rows.push({ id: String(rows.length + 1), ...record }); },
      update: async ({ id, record }: { id: string; record: Row }) => { Object.assign(rows.find(row => row.id === id)!, record); },
    },
  },
}));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
mock.module('zitejs/email', () => ({ Email: {} }));
const { loadMapLink, renewMapLink, turnOffMapLink } = await import('./pestec-map-link.server');
const { signMapLink, signPestecLink, verifyMapSignature, verifyPestecSignature, MAP_LINK_LABEL } = await import('./pestec-link.server');

const SECRET = 's'.repeat(32);
const OFF = { ready: true, url: '' };
const version = (url: string) => new URL(url).searchParams.get('v');

// Every test file shares one process, so the settings go back afterwards.
const savedEnv = { ...process.env };
afterAll(() => { process.env = savedEnv as typeof process.env; });

beforeEach(() => { rows = []; process.env.ZITE_PESTEC_LINK_SECRET = SECRET; });

describe('the shared Pestec map link', () => {
  it('is off until a supervisor makes one, then stays the same each time it is read', async () => {
    expect(await loadMapLink()).toEqual(OFF);
    const { url } = await renewMapLink();
    expect(url).toStartWith('https://8egyt2wsfk.zite.so/map?v=1&sig=');
    expect(await verifyMapSignature(SECRET, { v: 1, sig: new URL(url).searchParams.get('sig')! })).toBe(true);
    expect((await loadMapLink()).url).toBe(url);
  });

  it('gets a new version when replaced, and never goes back to an old one after being turned off', async () => {
    await renewMapLink();
    expect(version((await renewMapLink()).url)).toBe('2');
    expect(await turnOffMapLink()).toEqual(OFF);
    expect(await loadMapLink()).toEqual(OFF);
    expect(version((await renewMapLink()).url)).toBe('3');
    expect(rows).toHaveLength(1);
  });

  it('turns off every copy when two were saved at once', async () => {
    rows = [{ id: 'a', label: MAP_LINK_LABEL, active: true, sortOrder: 1 }, { id: 'b', label: MAP_LINK_LABEL, active: true, sortOrder: 2 }];
    await turnOffMapLink();
    expect(rows.map(row => row.active)).toEqual([false, false]);
  });

  it('ignores a bait product with the same name', async () => {
    rows = [{ id: 'a', label: MAP_LINK_LABEL, list: 'Bait product', active: true, sortOrder: 100 }];
    expect(await loadMapLink()).toEqual(OFF);
  });

  it('says so when the secret is missing', async () => {
    process.env.ZITE_PESTEC_LINK_SECRET = '';
    expect(await loadMapLink()).toEqual({ ready: false, url: '' });
    await expect(renewMapLink()).rejects.toThrow('ZITE_PESTEC_LINK_SECRET');
    expect(rows).toHaveLength(0);
  });

  it('can’t open a request, and a request link can’t open the map', async () => {
    expect(await verifyPestecSignature(SECRET, { requestId: 'r1', v: 1, exp: 9, sig: await signMapLink(SECRET, 1) })).toBe(false);
    expect(await verifyMapSignature(SECRET, { v: 1, sig: await signPestecLink(SECRET, 'r1', 1, 9) })).toBe(false);
  });
});
