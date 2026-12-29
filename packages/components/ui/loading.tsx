import * as React from 'react';

import { cn } from '../lib/utils';

/**
 * Gray blocks in place of a page or list that is still loading. Put `Skeleton` blocks inside, about the size of what will
 * come, so the page doesn't jump. `label` is what a screen reader says, such as "Loading locations".
 */
export function Loading({ label, className, children, ...props }: { label: string } & Omit<React.ComponentProps<'div'>, 'role' | 'aria-label'>) {
  // Many screen readers only read a change inside a status that is already on the page, so the words come a moment later.
  // Something that loads faster than that isn't read out at all.
  const [said, setSaid] = React.useState('');
  React.useEffect(() => {
    const timer = setTimeout(() => setSaid(label), 200);
    return () => clearTimeout(timer);
  }, [label]);
  return (
    <div role="status" className={cn('space-y-lg', className)} {...props}>
      {children}
      {/* Last, so the space between blocks isn't added above the first one. */}
      <span className="sr-only">{said}</span>
    </div>
  );
}
