import { useEffect, useState } from 'react';

/** Set in vite.config.ts. False when opening with no signal is switched off. */
declare const __OPEN_OFFLINE__: boolean;

/** Whether the app can open on this device with no signal. "framed" is inside another site's page, where it can't. */
export type OfflineOpen = 'checking' | 'ready' | 'not ready' | 'framed';

const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Stores the log page on this device so it opens with no signal, and keeps it up to date. Returns the cleanup.
 * The dev server has no worker file.
 */
export function startOfflineOpen(): (() => void) | undefined {
  if (!import.meta.env.PROD || window.top !== window || !navigator.serviceWorker) return;
  // Asks the phone not to clear waiting entries and the stored page when space runs low.
  void navigator.storage?.persist?.().catch(() => {});
  let checkedAt = 0;
  const check = async () => {
    if (document.visibilityState !== 'visible' || Date.now() - checkedAt < CHECK_EVERY_MS) return;
    checkedAt = Date.now();
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      // A brand new worker stores the page itself. An older one is asked to bring it up to date.
      registration.active?.postMessage('refresh');
      // Safari doesn't look for a new version on each visit, so ask.
      await registration.update();
    } catch (error) {
      checkedAt = 0;
      console.warn('Could not update what this device needs to open with no signal.', error);
    }
  };
  void check();
  // A home screen app can stay open for weeks without loading again.
  document.addEventListener('visibilitychange', check);
  return () => document.removeEventListener('visibilitychange', check);
}

async function hasStoredPage(): Promise<boolean> {
  if (!navigator.serviceWorker?.controller) return false;
  for (const name of await caches.keys()) {
    if (name.startsWith('offline-') && await (await caches.open(name)).match('/log')) return true;
  }
  return false;
}

/** Looks again every few seconds until the page is stored. */
export function useOfflineOpen(active: boolean): OfflineOpen {
  const [state, setState] = useState<OfflineOpen>('checking');
  useEffect(() => {
    // Zite builds with its own vite.config.ts, so there this is never set.
    if (!active || typeof __OPEN_OFFLINE__ === 'undefined' || !__OPEN_OFFLINE__) return;
    if (window.top !== window) return setState('framed');
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    const check = async () => {
      const ready = await hasStoredPage().catch(() => false);
      if (!current) return;
      setState(ready ? 'ready' : 'not ready');
      if (!ready) timer = setTimeout(check, 3000);
    };
    void check();
    return () => { current = false; clearTimeout(timer); };
  }, [active]);
  return state;
}
