import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@project/components/ui/collapsible';

// Matches Tailwind's `sm` breakpoint. The app shell renders on the client only, so this is safe on first render.
const isWide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches;

/** True while the screen is at least `px` wide. Follows resizes and rotation. */
export function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** A card that folds away. Starts open on wider screens and closed on phones, unless `defaultOpen` is set. */
export function CollapsibleSection({ title, icon, summary, defaultOpen, children }: { title: string; icon: ReactNode; summary?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(() => defaultOpen ?? isWide());
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section className="rounded-2xl border bg-card shadow-sm">
        <CollapsibleTrigger className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="text-primary [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{title}</span>
            {summary && !open && <span className="block truncate text-xs text-muted-foreground">{summary}</span>}
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        </CollapsibleTrigger>
        <CollapsibleContent className="px-5 pb-5">{children}</CollapsibleContent>
      </section>
    </Collapsible>
  );
}
