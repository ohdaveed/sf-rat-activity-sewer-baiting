import * as React from 'react';

import { useToastClearance } from '../hooks/use-toast-clearance';
import { cn } from '../lib/utils';
import { Button, type ButtonProps } from './button';

const SHADOW = 'shadow-[0_4px_8px_3px_rgb(var(--shadow-rgb)_/_0.12),0_1px_3px_rgb(var(--shadow-rgb)_/_0.24)]';

/**
 * Holds the page's one main action over the bottom right corner, above the bottom bar and beside the rail.
 * Messages appear above it, and the page leaves room for it at the end. Draw it only while there is something to act on.
 */
export function FabDock({ className, children }: { className?: string; children: React.ReactNode }) {
  const dock = useToastClearance();
  return (
    <div
      ref={dock}
      className="pointer-events-none fixed bottom-[var(--bottom-nav-h,0px)] left-[var(--nav-rail-w,0px)] right-0 z-30 flex flex-col items-end gap-sm p-lg sm:px-xl"
    >
      <div className={cn('pointer-events-auto max-w-full animate-in fade-in-0 zoom-in-95 duration-surface-enter ease-surface-enter', className)}>{children}</div>
    </div>
  );
}

/** Text that takes the button's place for a moment, such as progress while it sends. */
export function FabStatus({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('flex min-h-14 items-center gap-md rounded-[16px] bg-surface py-xs pl-lg pr-sm', SHADOW, className)}>{children}</div>;
}

/** Material 3's extended FAB: an icon and words, 56px tall with 16px corners. */
export const ExtendedFab = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} type="button" className={cn('min-h-14 max-w-full whitespace-normal rounded-[16px] tabular-nums [&_svg]:size-5', SHADOW, className)} {...props} />
));
ExtendedFab.displayName = 'ExtendedFab';
