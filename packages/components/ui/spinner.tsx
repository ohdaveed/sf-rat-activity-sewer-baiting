import { Loader2 } from 'lucide-react';

import { cn } from '../lib/utils';

/**
 * Says that something is working. Always put words beside it, such as "Sending…": a screen reader skips the picture.
 * It is 16px, or 20px in a large button. With reduced motion on, it turns slowly instead of stopping (index.css).
 */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-4 shrink-0 animate-spin', className)} aria-hidden="true" />;
}
