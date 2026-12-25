import { countLabel } from '../lib/attention';

/**
 * How much is waiting, beside a navigation label. Name the page with `on` where the label beside it is another one.
 * `quiet` is for the navy header while another page is open, so the count doesn't outshine the active tab.
 */
export function WaitingCount({ count, on, quiet = false, className = '' }: { count: number; on?: string; quiet?: boolean; className?: string }) {
  if (count <= 0) return null;
  return (
    <>
      <span aria-hidden="true" className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none tabular-nums ${quiet ? 'bg-brand-foreground/15 text-brand-foreground' : 'bg-accent text-accent-foreground'} ${className}`}>{countLabel(count)}</span>
      <span className="sr-only"> ({count} waiting{on ? ` on ${on}` : ''})</span>
    </>
  );
}
