import { cn } from './utils';

// Choices drawn as plain buttons with `aria-pressed`, so every page draws them the same way.

/** A filter that is on or off. Put a check, or the layer's own mark, before the words when it is on. */
export const filterChipClass = (on: boolean) => cn(
  'inline-flex min-h-tap cursor-pointer items-center gap-sm whitespace-nowrap rounded-lg border px-md font-label text-label-md tabular-nums transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  on ? 'border-primary/30 bg-secondary text-on-secondary hover:bg-brand-soft active:brightness-95' : 'border-border bg-surface text-foreground hover:bg-primary/[0.08] active:bg-primary/10',
);

/** The outline around connected buttons where one is picked. Add `inline-flex` or `grid`. */
export const segmentGroupClass = 'divide-x divide-input overflow-hidden rounded-full border border-input bg-surface';

/** The same group on a gray page, where the white fill shows the shape and no outline is needed. */
export const segmentFilledGroupClass = 'overflow-hidden rounded-full bg-surface';

/** One of the connected buttons. The focus ring is inside, because the group cuts off anything past its edge. */
export const segmentClass = (on: boolean) => cn(
  'inline-flex min-h-tap cursor-pointer items-center justify-center gap-xs whitespace-nowrap px-sm font-label text-label-md tabular-nums transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-md',
  on ? 'bg-secondary text-on-secondary' : 'text-foreground hover:bg-primary/[0.08] active:bg-primary/10',
);

/**
 * For a group with no room for a check, such as five dates on a phone: a solid bar marks the picked one, so it doesn't
 * rest on the pale tint alone.
 */
export const segmentBarClass = (on: boolean) => cn(segmentClass(on), on && "relative after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-primary after:content-[''] forced-colors:after:bg-[Highlight]");

/** The row of headings on a data table. */
export const tableHeadClass = 'h-14 border-b border-border bg-muted/60 font-label text-label-sm font-medium text-muted-foreground [&>th]:font-medium';
