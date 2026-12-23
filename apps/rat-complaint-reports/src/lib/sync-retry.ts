/** How long to wait before each automatic try. The last one repeats. */
export const RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 300_000];

export type SyncRetry = {
  /** Call on every queue change. Waits while something is pending and nothing is syncing. */
  update(queue: { pending: number; syncing: boolean }): void;
  /** Starts again from the shortest wait, for when signal comes back. */
  reset(): void;
  stop(): void;
};

/**
 * Tries waiting items again on a timer. A request can fail while the phone still says it's online,
 * and then no browser event comes to start the next try.
 */
export function createSyncRetry(sync: () => Promise<void>): SyncRetry {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let step = 0;
  let pending = 0;
  let syncing = false;
  let stopped = false;

  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const arm = () => {
    if (stopped || timer !== null || syncing || !pending) return;
    timer = setTimeout(() => void run(), RETRY_DELAYS_MS[Math.min(step, RETRY_DELAYS_MS.length - 1)]);
  };
  const run = async () => {
    timer = null;
    step += 1;
    try {
      await sync();
    } catch (error) {
      console.warn('Automatic sync failed. It will try again.', error);
    }
    arm();
  };

  return {
    update(queue) {
      // Something was added or got through, so the next try is worth making soon.
      if (queue.pending !== pending) {
        step = 0;
        clear();
      }
      ({ pending, syncing } = queue);
      if (syncing) clear();
      arm();
    },
    reset() {
      step = 0;
      clear();
      arm();
    },
    stop() {
      stopped = true;
      clear();
    },
  };
}
