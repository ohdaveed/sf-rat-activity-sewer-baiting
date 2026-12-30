import * as React from 'react';

import { cn } from '../lib/utils';

const LOOK = {
  /** Where a list would be. */
  dashed: 'rounded-lg border border-dashed border-border bg-surface',
  /** A list that didn't load. Add `role="alert"` and a Try again button. */
  solid: 'rounded-lg border border-border bg-surface',
  /** Inside a card that already has an outline. */
  plain: '',
} as const;

/** What shows in place of a list with nothing in it: why it is empty, and the way on where there is one. */
export function EmptyState({ look = 'dashed', align = 'center', icon, title, heading: Heading = 'p', action, className, children, ...props }: {
  look?: keyof typeof LOOK;
  /** `start` is for one line under a heading inside a page that has more on it. */
  align?: 'center' | 'start';
  icon?: React.ReactNode;
  title?: React.ReactNode;
  heading?: 'p' | 'h2' | 'h3';
  action?: React.ReactNode;
} & Omit<React.ComponentProps<'div'>, 'title'>) {
  return (
    <div
      className={cn('font-body text-body-sm text-muted-foreground', LOOK[look], align === 'center' ? 'flex flex-col items-center p-2xl text-center' : 'p-lg', className)}
      {...props}
    >
      {icon && <span className="mb-md text-primary [&_svg]:size-8" aria-hidden="true">{icon}</span>}
      {title && <Heading className="font-label text-label-lg font-semibold text-foreground">{title}</Heading>}
      {children && <div className={cn('max-w-xl break-words', title && 'mt-xs')}>{children}</div>}
      {action && <div className="mt-lg flex flex-wrap justify-center gap-sm">{action}</div>}
    </div>
  );
}
