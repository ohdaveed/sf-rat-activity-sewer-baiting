import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';

import { cn } from '../lib/utils';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('p-sm', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0',
        month: 'space-y-4',
        caption: 'relative flex h-11 items-center justify-center',
        caption_label: 'text-sm font-medium',
        nav: 'space-x-1 flex items-center',
        nav_button: 'grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-primary/[0.08] active:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        nav_button_previous: 'absolute left-0',
        nav_button_next: 'absolute right-0',
        table: 'w-full border-collapse',
        head_row: 'flex',
        head_cell:
          'w-10 text-label-sm font-normal text-muted-foreground',
        row: 'mt-1 flex w-full',
        cell: cn(
          'relative p-0 text-center text-sm focus-within:relative focus-within:z-20 ',
          props.mode === 'range'
            ? '[&:has([aria-selected])]:bg-secondary [&:has(>.day-range-end)]:rounded-r-md [&:has(>.day-range-start)]:rounded-l-md first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md'
            : '',
        ),
        // A 40px circle. `after` fills the gap between rows, so the tap area is 44px tall.
        day: "relative h-10 w-10 rounded-full p-0 font-body text-body-sm text-foreground transition-colors after:absolute after:inset-x-0 after:-inset-y-0.5 after:content-[''] hover:bg-primary/[0.08] active:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        day_range_start: 'day-range-start',
        day_range_end: 'day-range-end',
        day_selected:
          'aria-selected:bg-primary aria-selected:text-on-primary aria-selected:hover:bg-primary',
        // Outlined, not filled: yellow means "needs attention" in these apps.
        day_today: 'border border-primary font-medium [&:not([aria-selected=true])]:text-primary',
        day_outside:
          'day-outside [&:not([aria-selected=true])]:text-muted-foreground',
        day_disabled: 'text-muted-foreground opacity-50',
        day_range_middle:
          'day-range-middle [&.day-range-middle]:!bg-secondary [&.day-range-middle]:!text-on-secondary',
        day_hidden: 'invisible',
        ...classNames,
      }}
      components={{
        IconLeft: ({ className, ...props }) => (
          <ChevronLeft className={cn('h-4 w-4', className)} {...props} />
        ),
        IconRight: ({ className, ...props }) => (
          <ChevronRight className={cn('h-4 w-4', className)} {...props} />
        ),
      }}
      {...props}
    />
  );
}
Calendar.displayName = 'Calendar';

export { Calendar };
