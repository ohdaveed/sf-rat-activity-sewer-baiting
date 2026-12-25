import { afterEach, beforeEach, expect, test } from 'bun:test';
import { QueryClient, QueryObserver, onlineManager } from '@tanstack/react-query';
import { failFastWithoutSignal, retryOnlyWithSignal } from './offline-loads';

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const noSignal = async () => { throw new TypeError('Failed to fetch'); };
const settle = (load: Promise<unknown>) => Promise.race([
  load.then(() => 'loaded', () => 'failed'),
  new Promise(resolve => setTimeout(() => resolve('still waiting'), 300)),
]);

beforeEach(() => {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  onlineManager.setOnline(false);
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

test('the other query defaults are kept', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5, refetchOnWindowFocus: false } } });
  failFastWithoutSignal(client);
  expect(client.getDefaultOptions().queries).toEqual({ staleTime: 5, refetchOnWindowFocus: false, networkMode: 'offlineFirst' });
});

test('retries twice with signal', () => {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  expect([0, 1, 2].map(count => retryOnlyWithSignal(count))).toEqual([true, true, false]);
});
