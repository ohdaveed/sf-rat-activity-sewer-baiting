import * as React from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@project/components/ui/tooltip';
import { cn } from '@project/components/lib/utils';

/**
 * A pencil with no word, for the top right corner of a card or of a line in it.
 * `tip` pops up when the pointer or the keyboard focus is on it, and says which thing the pencil edits, since one
 * card can hold several pencils. `label` is what a screen reader says, and should name the thing in full:
 * "Edit mosquito report: 167 Noe Street". The gray hover fill shows on desktop that it can be clicked.
 */
export const EditPencil = React.forwardRef<HTMLButtonElement, { label: string; tip?: string } & Omit<React.ComponentProps<typeof Button>, 'children' | 'aria-label'>>(
  ({ label, tip = 'Edit', className, ...props }, ref) => (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button ref={ref} type="button" variant="ghost" size="icon" aria-label={label} className={cn('h-11 w-11 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground', className)} {...props}>
            <Pencil className="h-5 w-5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="left">{tip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
);
EditPencil.displayName = 'EditPencil';
