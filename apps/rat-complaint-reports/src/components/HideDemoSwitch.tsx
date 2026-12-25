import { useEffect, useState } from 'react';
import { Switch } from '@project/components/ui/switch';

const HIDE_DEMO_KEY = 'review.hideDemo';
/** The choice is kept on this device. Private browsing can refuse storage, and then it lasts for the visit. The server can't see it and reads it as off. */
export const readHideDemo = () => { try { return window.localStorage.getItem(HIDE_DEMO_KEY) === '1'; } catch { return false; } };
const saveHideDemo = (hide: boolean) => { try { window.localStorage.setItem(HIDE_DEMO_KEY, hide ? '1' : '0'); } catch { /* kept for this visit only */ } };

/** Whether records named DEMO or TEST are hidden. Review and the PUR Log share the choice. */
export function useHideDemo() {
  const [hide, setHide] = useState(false);
  useEffect(() => { setHide(readHideDemo()); }, []);
  return [hide, (next: boolean) => { setHide(next); saveHideDemo(next); }] as const;
}

/** Only shown while there are demo or test records, so it goes away when they are cleared. */
export function HideDemoSwitch({ hide, count, onChange, className = '' }: { hide: boolean; count: number; onChange: (hide: boolean) => void; className?: string }) {
  if (count <= 0) return null;
  return (
    <div className={`flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm ${className}`}>
      <label htmlFor="hide-demo" className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
        <Switch id="hide-demo" checked={hide} onCheckedChange={onChange} />
        Hide demo and test records
      </label>
      <p className="text-muted-foreground" aria-live="polite">{hide ? `${count} hidden` : `${count} named DEMO or TEST`}</p>
    </div>
  );
}
