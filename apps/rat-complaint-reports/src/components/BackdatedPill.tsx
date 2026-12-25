import { Badge } from '@project/components/ui/badge';

/**
 * Marks something seen before it was entered. Its words are set here once, for the form and for Review.
 * A backdated record is off the normal path, so it is a `caution` pill. It is a span, so it can sit inside a line of text.
 */
export function BackdatedPill({ className }: { className?: string }) {
  return <Badge tone="caution" className={className}>Backdated</Badge>;
}
