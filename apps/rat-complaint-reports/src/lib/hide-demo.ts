import { useState } from 'react';

// One choice for every page that can hide demo and test records, kept on this device.
// The key keeps its first name so the choice people already made on the Review page still holds.
const HIDE_DEMO_KEY = 'review.hideDemo';

/** Private browsing can refuse storage, and then the choice lasts for the visit. */
const readHideDemo = () => { try { return window.localStorage.getItem(HIDE_DEMO_KEY) === '1'; } catch { return false; } };
const saveHideDemo = (hide: boolean) => { try { window.localStorage.setItem(HIDE_DEMO_KEY, hide ? '1' : '0'); } catch { /* kept for this visit only */ } };

/** Whether demo and test records are hidden, and a way to change it. */
export function useHideDemo() {
  const [hide, setHide] = useState(readHideDemo);
  return [hide, (next: boolean) => { setHide(next); saveHideDemo(next); }] as const;
}
