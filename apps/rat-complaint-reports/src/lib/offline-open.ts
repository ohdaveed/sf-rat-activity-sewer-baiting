import { useEffect, useState } from 'react';

/** Whether the app can open on this device with no signal. "framed" is inside another site's page, where it can't. */
export type OfflineOpen = 'checking' | 'ready' | 'not ready' | 'framed';

/** Stores the log page on this device so it opens with no signal. The dev server has no worker file. */
export function startOfflineOpen(): void {
  if (!import.meta.env.PROD || window.top !== window || !navigator.serviceWorker) return;
  navigator.serviceWorker.register('/sw.js')
    // A brand new worker stores the page itself. An older one is asked to bring it up to date.
    .then(registration => registration.active?.postMessage('refresh'))
    .catch(error => console.warn('Could not set up opening with no signal.', error));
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
    if (!active) return;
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
