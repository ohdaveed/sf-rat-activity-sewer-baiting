import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Link } from '@tanstack/react-router';
import { isMissingRecord } from '../lib/missing-record';

const LISTS = {
  complaint: { to: '/', label: 'All complaints' },
  request: { to: '/baiting-requests', label: 'All requests' },
  location: { to: '/locations', label: 'All locations' },
} as const;

/** Shown when one record's page can't open: it doesn't exist, or it didn't load. Only the second is worth trying again. */
export function RecordProblem({ kind, error, onRetry }: { kind: keyof typeof LISTS; error: unknown; onRetry: () => void }) {
  const missing = isMissingRecord(error);
  const list = LISTS[kind];
  return (
    <Card role="alert" className="mx-auto max-w-3xl p-8 text-center">
      <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">{missing ? `We couldn’t find this ${kind}` : `This ${kind} didn’t load`}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{missing ? 'It may have been archived or deleted, or the link may be wrong.' : 'Check your connection and try again.'}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        {!missing && <Button className="h-11" onClick={onRetry}>Try again</Button>}
        <Button asChild variant={missing ? 'default' : 'outline'} className="h-11"><Link to={list.to}>{list.label}</Link></Button>
      </div>
    </Card>
  );
}
