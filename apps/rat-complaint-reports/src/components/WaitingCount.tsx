import { PILL_DOTS } from '@project/components/lib/badge-tones';
import { countLabel } from '../lib/attention';

/**
 * How much is waiting, beside a navigation label. Name the page with `on` where the label beside it is another one.
 * `quiet` is for the navy header while another page is open, so the count doesn't outshine the active tab.
 * `dot` draws a small dot with no number, for a label that only leads to the page: the number is one tap away,
 * beside the page's own name. Screen readers hear the count either way.
 */
export function WaitingCount({ count, on, quiet = false, dot = false, className = '' }: { count: number; on?: string; quiet?: boolean; dot?: boolean; className?: string }) {
  if (count <= 0) return null;
  return (
    <>
      {dot
        ? <span aria-hidden="true" className={`${PILL_DOTS.caution} ${className}`} />
        : <span aria-hidden="true" className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none tabular-nums ${quiet ? 'bg-brand-foreground/15 text-brand-foreground' : 'bg-accent text-accent-foreground'} ${className}`}>{countLabel(count)}</span>}
      <span className="sr-only"> ({count} waiting{on ? ` on ${on}` : ''})</span>
    </>
  );
}
