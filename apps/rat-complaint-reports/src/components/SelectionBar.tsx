import { X } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { cn } from '@project/components/lib/utils';

/**
 * Sits on top of a list that can be ticked. It turns light blue once something is ticked, and says how many the
 * button in the corner will act on.
 */
export function SelectionBar({ id, count, all, total, max, scope = '', disabled = false, onAll, onClear, className }: {
  id: string;
  count: number;
  /** Every row the tick box names is ticked: the whole list, or the first batch of a long one. Other rows don't count. */
  all: boolean;
  /** How many can be ticked in the list as it is filtered now. */
  total: number;
  /** The most that can be sent at once. */
  max: number;
  /** The filter that is on, such as "High", so the count isn't taken for the whole tab. */
  scope?: string;
  disabled?: boolean;
  onAll: () => void;
  onClear: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex min-h-14 flex-wrap items-center gap-x-lg px-lg font-label text-label-md transition-colors duration-state-change ease-state-change', count > 0 && 'bg-secondary text-on-secondary', className)}>
      <label htmlFor={id} className="flex min-h-12 cursor-pointer items-center gap-md tabular-nums">
        <Checkbox id={id} disabled={disabled} checked={all ? true : count > 0 ? 'indeterminate' : false} onCheckedChange={() => (all ? onClear() : onAll())} />
        {total > max ? `Select first ${max}` : `Select all ${total}`}{scope && ` ${scope}`}
      </label>
      <p aria-live="polite" className="font-semibold tabular-nums">{count > 0 && `${count} selected`}</p>
      {count > 0 && <Button type="button" variant="ghost" className="-mr-md ml-auto min-h-12 font-label text-label-md" disabled={disabled} onClick={() => { onClear(); document.getElementById(id)?.focus(); }}><X aria-hidden="true" />Clear</Button>}
      {count >= max && total > max && <p className="w-full pb-sm font-body text-body-sm">Send up to {max} at a time.</p>}
    </div>
  );
}
