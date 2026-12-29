import * as React from 'react';

import { cn } from '../lib/utils';

/**
 * The phone's or computer's own pick list, in a box that matches `Input`. Use it for every plain drop-down: phones
 * open their own list, which is easier to use outdoors. The arrow comes from each app's index.css. The text is 16px on
 * phones so iOS doesn't zoom in.
 */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<'select'>>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'min-h-tap w-full rounded border border-input bg-surface px-md font-body text-body-md text-foreground transition-colors duration-state-change ease-state-change hover:border-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:border-border disabled:bg-muted disabled:text-muted-foreground aria-[invalid=true]:border-2 aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive sm:text-body-sm',
      className,
    )}
    {...props}
  />
));
NativeSelect.displayName = 'NativeSelect';
