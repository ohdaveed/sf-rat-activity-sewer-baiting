import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from '@project/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@project/components/ui/collapsible';

// Matches Tailwind's `sm` breakpoint. The server and first browser render use the same baseline; the effect applies the device width after hydration.
const isWide = () => window.matchMedia('(min-width: 640px)').matches;

/** True while the screen is at least `px` wide. Follows resizes and rotation. */
export function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(false);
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
  const [open, setOpen] = useState(defaultOpen ?? false);
  // The page opens these itself on a wide screen. Only a tap should move.
  const [tapped, setTapped] = useState(false);
  useEffect(() => {
    if (defaultOpen === undefined) setOpen(isWide());
  }, [defaultOpen]);
  return (
    <Collapsible open={open} onOpenChange={next => { setTapped(true); setOpen(next); }} asChild>
      <Card asChild>
        <section>
          <h2>
          <CollapsibleTrigger className="flex min-h-14 w-full items-center gap-3 rounded px-5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="text-primary [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-headline text-headline-sm">{title}</span>
              {summary && !open && <span className="block truncate font-label text-label-sm font-normal text-muted-foreground">{summary}</span>}
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
          </CollapsibleTrigger>
          </h2>
          <CollapsibleContent animate={tapped} className="px-5 pb-5">{children}</CollapsibleContent>
        </section>
      </Card>
    </Collapsible>
  );
}
