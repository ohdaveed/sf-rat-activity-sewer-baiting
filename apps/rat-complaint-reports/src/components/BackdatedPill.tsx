import { badgeClass } from '@project/components/lib/badge-tones';
import { cn } from '@project/components/lib/utils';

/**
 * Marks something seen before it was entered. Its words are set here once, for the form and for Review. Its look is the `caution` badge tone.
 * A span, so it can sit inside a line of text.
 */
export function BackdatedPill({ className }: { className?: string }) {
  return <span className={cn(badgeClass('caution'), className)}>Backdated</span>;
}
