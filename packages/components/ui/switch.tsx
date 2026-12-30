'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import * as SwitchPrimitives from '@radix-ui/react-switch';

import { cn } from '../lib/utils';

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      // 52 by 32px. `after` makes the tap area 48px tall.
      "group peer relative inline-flex h-8 w-[52px] shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors duration-state-change ease-state-change after:absolute after:-inset-x-0.5 after:-inset-y-2.5 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=unchecked]:border-input data-[state=unchecked]:bg-muted",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        'pointer-events-none grid h-6 w-6 place-items-center rounded-full transition-transform duration-state-change ease-state-change data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-on-primary data-[state=checked]:text-primary data-[state=unchecked]:translate-x-0.5 data-[state=unchecked]:scale-[0.667] data-[state=unchecked]:bg-muted-foreground',
      )}
    >
      <Check className="hidden h-4 w-4 group-data-[state=checked]:block" strokeWidth={3} aria-hidden="true" />
    </SwitchPrimitives.Thumb>
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
