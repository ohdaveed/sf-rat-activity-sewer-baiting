import { countLabel } from '../lib/attention';

/** How much is waiting, beside a navigation label. Name the page with `on` where the label beside it is another one. */
export function WaitingCount({ count, on, className = '' }: { count: number; on?: string; className?: string }) {
  if (count <= 0) return null;
  return (
    <>
      <span aria-hidden="true" className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold leading-none tabular-nums text-accent-foreground ${className}`}>{countLabel(count)}</span>
      <span className="sr-only"> ({count} waiting{on ? ` on ${on}` : ''})</span>
    </>
  );
}
