import { Check } from 'lucide-react';
import { cn } from '../lib/utils';

/** The check on a picked filter chip or connected button. `aria-pressed` on the button says the same to a screen reader. */
export function PickedCheck({ on, className }: { on: boolean; className?: string }) {
  return on ? <Check className={cn('h-4 w-4 shrink-0', className)} aria-hidden="true" /> : null;
}
