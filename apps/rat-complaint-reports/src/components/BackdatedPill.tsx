import { Badge } from '@project/components/ui/badge';
import { BACKDATED_BADGE } from '../lib/status';

/**
 * Marks something seen before it was entered. Its words are set here once, for the form and for Review.
 * A backdated record is off the normal path but asks for nothing, so it is an `info` pill with no dot. It is a span, so it can sit inside a line of text.
 */
export function BackdatedPill({ className }: { className?: string }) {
  return <Badge tone={BACKDATED_BADGE.tone} className={className}>{BACKDATED_BADGE.label}</Badge>;
}
