import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { QueryClient, QueryObserver, environmentManager, onlineManager } from '@tanstack/react-query';
import { failFastWithoutSignal, retryOnlyWithSignal } from './offline-loads';

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const noSignal = async () => { throw new TypeError('Failed to fetch'); };
const settle = (load: Promise<unknown>) => Promise.race([
  load.then(() => 'loaded', () => 'failed'),
  new Promise(resolve => setTimeout(() => resolve('still waiting'), 300)),
]);

const signal = (on: boolean) => {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: on }, configurable: true });
  onlineManager.setOnline(on);
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// With no window, React Query thinks it's on a server and turns off retries, which hides the waiting tested here.
beforeAll(() => environmentManager.setIsServer(() => false));
afterAll(() => environmentManager.setIsServer(() => typeof window === 'undefined'));
beforeEach(() => {
  signal(false);
});
afterEach(() => {
  onlineManager.setOnline(true);
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
});

test('a page load fails at once with no signal, instead of waiting for it', async () => {
  const client = new QueryClient();
  failFastWithoutSignal(client);
  expect(await settle(client.query({ queryKey: ['a'], queryFn: noSignal }))).toBe('failed');
});

test('a page load does not wait on the same query already on screen', async () => {
  const client = new QueryClient();
  failFastWithoutSignal(client);
  const options = { queryKey: ['a'], queryFn: noSignal, retry: retryOnlyWithSignal };
  const stop = new QueryObserver(client, options).subscribe(() => undefined);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(await settle(client.query(options))).toBe('failed');
  stop();
});

test('a page load does not wait when signal came back for a moment and dropped again', async () => {
  const client = new QueryClient();
  failFastWithoutSignal(client);
  client.mount();
  let reachable = true;
  let calls = 0;
  // Like the header's own queries: on screen the whole time, with no retry rule of their own.
  const options = { queryKey: ['a'], queryFn: async () => { calls += 1; return reachable ? 'data' : noSignal(); }, staleTime: 1, retryDelay: 50 };
  signal(true);
  const stop = new QueryObserver(client, options).subscribe(() => undefined);
  await wait(20);
  reachable = false;
  signal(false);
  signal(true);
  await wait(20);
  expect(calls).toBe(2); // Signal coming back still refreshes what's on screen.
  signal(false);
  await wait(300); // Past every retry.
  expect(await settle(client.query(options))).toBe('failed');
  stop();
  client.unmount();
});

test('the other query defaults are kept', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5, refetchOnWindowFocus: false } } });
  failFastWithoutSignal(client);
  expect(client.getDefaultOptions().queries).toMatchObject({ staleTime: 5, refetchOnWindowFocus: false });
});

test('retries twice with signal', () => {
  signal(true);
  expect([0, 1, 2].map(count => retryOnlyWithSignal(count))).toEqual([true, true, false]);
});
