import * as React from 'react';
import { filterChipClass } from '../lib/choice-styles';
import { cn } from '../lib/utils';
import { PickedCheck } from './picked-check';

/** A filter that is on or off. It shows a check when it is on, in place of its `icon` if it has one. */
export function FilterChip({ on, icon, mark, className, children, ...props }: {
  on: boolean;
  /** Shown when the filter is off. */
  icon?: React.ReactNode;
  /** The filter's own sign on the map, such as a colored pin. It stays in place of the check, so it works as the map's key. */
  mark?: React.ReactNode;
} & Omit<React.ComponentProps<'button'>, 'type' | 'aria-pressed'>) {
  return (
    <button type="button" aria-pressed={on} className={cn(filterChipClass(on), 'disabled:cursor-not-allowed disabled:opacity-50', className)} {...props}>
      {mark ?? (on ? <PickedCheck on /> : icon)}
      {children}
    </button>
  );
}
