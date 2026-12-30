import { useSyncExternalStore } from 'react';
import { Switch } from '@project/components/ui/switch';

const HIDE_DEMO_KEY = 'review.hideDemo';
const listeners = new Set<() => void>();
/** Set when the browser refuses storage, as private browsing can. The choice then lasts for the visit. */
let unsaved: boolean | null = null;
/** The choice is kept on this device. The server can't see it and reads it as off. */
export const readHideDemo = () => {
  if (unsaved !== null) return unsaved;
  try { return window.localStorage.getItem(HIDE_DEMO_KEY) === '1'; } catch { return false; }
};
const saveHideDemo = (hide: boolean) => {
  try { window.localStorage.setItem(HIDE_DEMO_KEY, hide ? '1' : '0'); unsaved = null; } catch { unsaved = hide; }
  for (const changed of listeners) changed();
};
const subscribe = (changed: () => void) => {
  listeners.add(changed);
  // Another tab changing the switch.
  window.addEventListener('storage', changed);
  return () => { listeners.delete(changed); window.removeEventListener('storage', changed); };
};

/**
 * Whether records named DEMO or TEST are hidden. Review, Locations and the PUR Log share the choice.
 * A page drawn on the server starts with it off and picks up the saved choice once the browser takes over.
 * A page opened from another page has it from the first draw, so its list is asked for once.
 */
export function useHideDemo() {
  const hide = useSyncExternalStore(subscribe, readHideDemo, () => false);
  return [hide, saveHideDemo] as const;
}

/** Only shown while there are demo or test records, so it goes away when they are cleared. */
export function HideDemoSwitch({ hide, count, onChange, className = '' }: { hide: boolean; count: number; onChange: (hide: boolean) => void; className?: string }) {
  if (count <= 0) return null;
  return (
    <div className={`flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 text-sm ${className}`}>
      <label htmlFor="hide-demo" className="flex min-h-12 cursor-pointer items-center gap-3 font-medium">
        <Switch id="hide-demo" checked={hide} onCheckedChange={onChange} />
        Hide demo and test records
      </label>
      {/* The numbers on the page change with the switch. Only a screen reader needs to be told. */}
      <span className="sr-only" aria-live="polite">{hide ? `${count} hidden` : ''}</span>
    </div>
  );
}
