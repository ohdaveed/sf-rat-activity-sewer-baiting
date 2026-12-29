'use client';

import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';

import { cn } from '../lib/utils';

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root>
>(({ className, value, ...props }, ref) => {
  const done = Math.min(100, Math.max(0, value || 0));
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={value}
      className={cn('flex h-1 w-full', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className="h-full shrink-0 rounded-full bg-primary transition-[width]"
        style={{ width: `${done}%` }}
      />
      {/* The rest of the track, after a small gap. The dot marks where the bar ends, because the track is pale. */}
      {done < 100 && (
        <span
          className={cn(
            'flex h-full min-w-1 flex-1 justify-end rounded-full bg-secondary',
            done > 0 && 'ml-1',
          )}
        >
          <span className="h-1 w-1 rounded-full bg-primary" />
        </span>
      )}
    </ProgressPrimitive.Root>
  );
});
Progress.displayName = ProgressPrimitive.Root.displayName;

export { Progress };
