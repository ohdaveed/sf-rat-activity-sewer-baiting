import * as React from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '../lib/utils';

const LOOK = {
  /** A white box with a thin outline. */
  outlined: { box: 'rounded border border-border bg-surface', row: 'justify-between px-md', body: 'border-t border-border p-md' },
  /** The same box with no outline, for a gray page. */
  filled: { box: 'rounded bg-surface', row: 'justify-between px-lg', body: 'border-t border-border' },
  /** No box, for a line inside a card. The arrow sits beside the words. */
  plain: { box: '', row: '-ml-sm w-fit max-w-[calc(100%_+_0.5rem)] px-sm', body: 'pb-sm' },
} as const;

/**
 * A section that folds out when its row is tapped. It is a native `<details>`, so it works before the page's code loads,
 * and "Find in page" can open it. The arrow is always there, so the row looks like it opens.
 * Don't put a button or a link in `label`: the whole row is already a button.
 */
export function Disclosure({ label, icon, look = 'outlined', className, rowClassName, bodyClassName, children, ...props }: {
  label: React.ReactNode;
  icon?: React.ReactNode;
  look?: keyof typeof LOOK;
  /** For the row that is tapped. */
  rowClassName?: string;
  /** For the box around what folds out. */
  bodyClassName?: string;
} & Omit<React.ComponentProps<'details'>, 'ref'>) {
  const { box, row, body } = LOOK[look];
  return (
    <details className={cn('fold', box, className)} {...props}>
      <summary
        className={cn(
          'flex min-h-12 cursor-pointer list-none items-center gap-sm rounded font-label text-label-md tabular-nums transition-colors duration-state-change ease-state-change hover:bg-primary/[0.08] active:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden',
          row,
          rowClassName,
        )}
      >
        {icon && <span className="shrink-0 text-muted-foreground [&_svg]:size-4" aria-hidden="true">{icon}</span>}
        <span className={cn('min-w-0', look !== 'plain' && 'flex-1')}>{label}</span>
        {/* Only its own section turns the arrow, not an open one around it. */}
        <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform duration-state-change ease-state-change [details[open]>summary>&]:rotate-180" aria-hidden="true" />
      </summary>
      <div className={cn(body, bodyClassName)}>{children}</div>
    </details>
  );
}
