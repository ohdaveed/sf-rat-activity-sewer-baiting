import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DAY = 24 * 60 * 60 * 1000;
const FILES = '/_zite/immutable/';
const pageFor = (entry: string) => `<html><script src="${FILES}${entry}"></script>signed-in log page of ${entry}</html>`;
const PAGE_HTML = pageFor('entry-aaaaaaaa.js');
const htmlPage = (body = PAGE_HTML) => new Response(body, { headers: { 'content-type': 'text/html' } });
const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

/** Runs the worker file with stand-ins for the browser's cache, network and clock. */
function start(fetcher: (path: string) => Promise<Response>, on = true) {
  const stores = new Map<string, Map<string, Response>>();
  const pathOf = (key: string | { url: string }) => (typeof key === 'string' ? key : new URL(key.url).pathname);
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (key: string) => store.get(pathOf(key))?.clone(),
      put: async (key: string, response: Response) => { store.set(pathOf(key), response); },
    };
  };
  const caches = {
    open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name),
    match: async (key: string | { url: string }) => { for (const store of stores.values()) { const found = store.get(pathOf(key)); if (found) return found.clone(); } return undefined; },
  };
  const clock = { now: 1_000_000 };
  const listeners: Record<string, (event: unknown) => void> = {};
  const calls: string[] = [];
  const self = { location: { origin: 'https://app.test' }, addEventListener: (name: string, run: (event: unknown) => void) => { listeners[name] = run; }, skipWaiting: async () => { calls.push('skipWaiting'); }, clients: { claim: async () => {} }, registration: { unregister: async () => { calls.push('unregister'); } } };
  const fetchPath = (request: string | { url: string }) => fetcher(pathOf(request));
  // Waits are 1000 times shorter, so the tests don't sit through them.
  const run = new Function('self', 'caches', 'fetch', 'Date', 'setTimeout', 'Response', source.replace('const ON = true;', `const ON = ${on};`));
  run(self, caches, fetchPath, { now: () => clock.now }, (task: () => void, ms: number) => setTimeout(task, ms / 1000), Object.assign(function (body: string, init: ResponseInit) { return new Response(body, init); }, { redirect: (to: string) => new Response(null, { status: 302, headers: { location: to } }) }));
  const fire = async (name: string, extra = {}) => { const waits: Promise<unknown>[] = []; listeners[name]({ ...extra, waitUntil: (wait: Promise<unknown>) => waits.push(wait) }); await Promise.all(waits); };
  const visit = async (path: string) => {
    let answer: Promise<Response> | undefined;
    listeners.fetch({ request: { url: `https://app.test${path}`, method: 'GET', mode: 'navigate' }, waitUntil: () => {}, respondWith: (response: Promise<Response>) => { answer = response; } });
    return answer;
  };
  return { fire, visit, clock, stores, calls };
}

describe('the offline worker', () => {
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  const installed = async () => {
    let network: (path: string) => Promise<Response> = async path => (path === '/log' ? htmlPage() : new Response(''));
    const worker = start(path => network(path));
    await worker.fire('install');
    return { ...worker, setNetwork: (next: typeof network) => { network = next; } };
  };

  it('opens the stored log page with no signal, and sends the home page to it', async () => {
    const worker = await installed();
    worker.setNetwork(offline);
    assert.match(await (await worker.visit('/log'))!.text(), /signed-in log page/);
    assert.equal((await worker.visit('/'))!.headers.get('location'), '/log');
    assert.match(await (await worker.visit('/map'))!.text(), /needs a signal/);
  });

  it('opens the stored page when a weak signal hangs', async () => {
    const worker = await installed();
    worker.setNetwork(() => new Promise(() => {}));
    assert.match(await (await worker.visit('/log'))!.text(), /signed-in log page/);
  });

  it('stops opening the stored page 14 days after the last signed-in visit', async () => {
    const worker = await installed();
    worker.clock.now += 13 * DAY;
    await worker.fire('message', { data: 'refresh' });
    worker.setNetwork(offline);
    worker.clock.now += 13 * DAY;
    assert.match(await (await worker.visit('/log'))!.text(), /signed-in log page/);
    worker.clock.now += 2 * DAY;
    const page = await (await worker.visit('/log'))!.text();
    assert.match(page, /over 14 days/);
    assert.doesNotMatch(page, /signed-in log page/);
  });

  it('never stores a sign-in page, and does not finish installing with one', async () => {
    const signIn = async (path: string) => (path === '/log' ? htmlPage('<h1>Sign in</h1>') : new Response('js'));
    const fresh = start(signIn);
    await assert.rejects(fresh.fire('install'), /Could not store/);
    assert.deepEqual(fresh.calls, []);
    const worker = await installed();
    worker.setNetwork(signIn);
    await worker.fire('message', { data: 'refresh' });
    worker.setNetwork(offline);
    assert.match(await (await worker.visit('/log'))!.text(), /signed-in log page/);
  });

  it('stores every file the page leads to', async () => {
    const files: Record<string, string> = {
      'entry-aaaaaaaa.js': `m.f=["_zite/immutable/log-bbbbbbbb.js","_zite/immutable/main-cccccccc.css"];import"./not-hashed.js"`,
      'log-bbbbbbbb.js': 'import{a}from"./entry-aaaaaaaa.js"', 'main-cccccccc.css': 'src:url(./font-dddddddd.woff2)', 'font-dddddddd.woff2': '',
    };
    const worker = start(async path => (path === '/log' ? htmlPage() : path.slice(FILES.length) in files ? new Response(files[path.slice(FILES.length)]) : new Response('', { status: 404 })));
    await worker.fire('install');
    assert.deepEqual([...[...worker.stores.values()][0].keys()].sort(), [...Object.keys(files).map(file => FILES + file), '/log'].sort());
  });

  it('keeps the old build when a new one is missing a file, then moves to it once complete', async () => {
    const worker = await installed();
    const publish = (complete: boolean) => worker.setNetwork(async path => (path === '/log' ? htmlPage(pageFor('entry-eeeeeeee.js')) : new Response('', { status: complete ? 200 : 404 })));
    const openOffline = async () => { worker.setNetwork(offline); return (await worker.visit('/log'))!.text(); };
    publish(false);
    await worker.fire('message', { data: 'refresh' });
    assert.match(await openOffline(), /entry-aaaaaaaa/);
    worker.clock.now += 1000;
    publish(true);
    await worker.fire('message', { data: 'refresh' });
    assert.match(await openOffline(), /entry-eeeeeeee/);
    assert.equal(worker.stores.size, 2);
  });

  it('can be switched off', async () => {
    const off = start(offline, false);
    off.stores.set('offline-old', new Map());
    off.stores.set('something-else', new Map());
    await off.fire('install');
    await off.fire('activate');
    assert.deepEqual([[...off.stores.keys()], off.calls], [['something-else'], ['skipWaiting', 'unregister']]);
  });
});
