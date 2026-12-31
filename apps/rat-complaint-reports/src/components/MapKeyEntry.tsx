import type { ReactNode } from 'react';
import { Check } from 'lucide-react';

/** Highlights map-key entries for layers that are currently visible without fading hidden entries. */
export function MapKeyEntry({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <span
      title={active ? 'Shown on map' : 'Not shown on map'}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 ${active ? 'bg-secondary font-semibold text-secondary-foreground ring-1 ring-primary/30' : 'text-foreground'}`}
    >
      {children}
      {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span className="sr-only">{active ? 'Shown on map' : 'Not shown on map'}</span>
    </span>
  );
}
