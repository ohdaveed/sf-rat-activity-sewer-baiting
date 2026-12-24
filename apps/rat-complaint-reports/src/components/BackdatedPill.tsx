import { cn } from '@project/components/lib/utils';

/**
 * Marks something seen before it was entered. Its look is set here once, for the form and for Review.
 * A span, so it can sit inside a line of text.
 */
export function BackdatedPill({ className }: { className?: string }) {
  return <span className={cn('inline-flex items-center whitespace-nowrap rounded-md bg-warning px-2.5 py-0.5 text-xs font-semibold text-warning-foreground', className)}>Backdated</span>;
}
