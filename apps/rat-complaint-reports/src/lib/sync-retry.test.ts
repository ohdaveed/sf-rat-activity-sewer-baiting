import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSyncRetry, RETRY_DELAYS_MS } from './sync-retry';

const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

describe('createSyncRetry', () => {
  let waits: number[] = [];
  let fire: (() => void) | null = null;
  const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };

  beforeEach(() => {
    waits = [];
    fire = null;
    globalThis.setTimeout = ((run: () => void, ms: number) => { waits.push(ms); fire = run; return waits.length; }) as unknown as typeof setTimeout;
    globalThis.clearTimeout = (() => { fire = null; }) as typeof clearTimeout;
  });
  afterEach(() => { Object.assign(globalThis, real); });
  const tick = async () => { const run = fire; fire = null; run?.(); await settle(); };

  it('keeps trying without any browser event, waiting longer each time', async () => {
    let tries = 0;
    createSyncRetry(async () => { tries += 1; }).update({ pending: 1, syncing: false });
    for (let i = 0; i < 6; i += 1) await tick();
    assert.equal(tries, 6);
    assert.deepEqual(waits, [...RETRY_DELAYS_MS, 300_000, 300_000]);
  });

  it('keeps going after a try throws', async () => {
    createSyncRetry(async () => { throw new Error('storage'); }).update({ pending: 1, syncing: false });
    await tick();
    assert.ok(fire);
  });

  it('starts over when an item is added or gets through, and when signal returns', async () => {
    const retry = createSyncRetry(async () => {});
    retry.update({ pending: 1, syncing: false });
    await tick();
    retry.update({ pending: 2, syncing: false });
    await tick();
    retry.reset();
    assert.deepEqual(waits, [15_000, 30_000, 15_000, 30_000, 15_000]);
  });

  it('waits its turn during a sync, and stops when nothing is left', () => {
    const retry = createSyncRetry(async () => {});
    retry.update({ pending: 1, syncing: true });
    assert.equal(fire, null);
    retry.update({ pending: 1, syncing: false });
    assert.ok(fire);
    retry.update({ pending: 0, syncing: false });
    assert.equal(fire, null);
  });

  it('does nothing after it is stopped', () => {
    const retry = createSyncRetry(async () => {});
    retry.stop();
    retry.update({ pending: 1, syncing: false });
    assert.equal(fire, null);
  });
});
