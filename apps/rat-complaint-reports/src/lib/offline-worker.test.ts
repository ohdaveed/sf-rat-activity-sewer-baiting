import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DAY = 24 * 60 * 60 * 1000;
const PAGE_HTML = '<html><script src="/assets/entry-1.js"></script>signed-in log page</html>';
const htmlPage = (body = PAGE_HTML) => new Response(body, { headers: { 'content-type': 'text/html' } });
const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

/** Runs the worker file with stand-ins for the browser's cache, network and clock. */
function start(fetcher: (path: string) => Promise<Response>, file = 'offline-worker.js') {
  const stores = new Map<string, Map<string, Response>>();
  const pathOf = (key: string | { url: string }) => (typeof key === 'string' ? key : new URL(key.url).pathname);
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (key: string) => store.get(pathOf(key))?.clone(),
      put: async (key: string, response: Response) => { store.set(pathOf(key), response); },
      add: async (key: string) => { const response = await fetcher(key); if (!response.ok) throw new Error('add'); store.set(key, response); },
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
  const run = new Function('self', 'caches', 'fetch', 'Date', 'setTimeout', 'Response', `const VERSION = 'v1', FILES = ['/assets/entry-1.js'], ENTRY = '/assets/entry-1.js';\n${source(file)}`);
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
    let network: (path: string) => Promise<Response> = async path => (path === '/log' ? htmlPage() : new Response('js'));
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

  it('can be switched off', async () => {
    const off = start(offline, 'offline-worker-off.js');
    off.stores.set('offline-old', new Map());
    off.stores.set('something-else', new Map());
    await off.fire('install');
    await off.fire('activate');
    assert.deepEqual([[...off.stores.keys()], off.calls], [['something-else'], ['skipWaiting', 'unregister']]);
  });
});
