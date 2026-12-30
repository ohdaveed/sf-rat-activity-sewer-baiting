import { useEffect, useState, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { backLabel, cameFromHere } from '../lib/page-trail';

type Fallback = { to: '/' | '/map' | '/locations' | '/baiting-requests'; label: string };

/** `record` is the page's own path without filters, such as /complaints/123. Its sub-pages are never where Back goes. */
export function useGoBack(record: string, fallback: Fallback) {
  const router = useRouter();
  // History storage is browser-only; start from the same fallback on the server and hydrate, then restore the richer back destination.
  const [origin, setOrigin] = useState<ReturnType<typeof cameFromHere>>(null);
  useEffect(() => { setOrigin(cameFromHere(router.history, record)); }, [router, record]);
  const goBack = () => {
    const now = cameFromHere(router.history, record);
    // Going back in the browser's history keeps the other page's own Back link right.
    if (now) router.history.go(-now.steps);
    else void router.navigate({ to: fallback.to });
  };
  return { goBack, href: origin?.href ?? fallback.to, label: origin ? backLabel(origin.href) : fallback.label };
}

/** Returns to the page the person came from, with its filters. From an email or a typed address, it opens the full list. */
export function BackLink({ record, fallback, variant = 'ghost', className = '' }: { record: string; fallback: Fallback; variant?: 'ghost' | 'outline'; className?: string }) {
  const { goBack, href, label } = useGoBack(record, fallback);
  const onClick = (event: MouseEvent) => {
    // Opening it in a new tab still works.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goBack();
  };
  return (
    <Button asChild variant={variant} className={`h-11 ${variant === 'ghost' ? '-ml-3' : ''} ${className}`}>
      <a href={href} onClick={onClick}><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />{label}</a>
    </Button>
  );
}

export const COMPLAINTS: Fallback = { to: '/', label: 'All complaints' };
export const REQUESTS: Fallback = { to: '/baiting-requests', label: 'All requests' };
export const LOCATIONS: Fallback = { to: '/locations', label: 'All locations' };
export const MAP: Fallback = { to: '/map', label: 'Activity map' };
