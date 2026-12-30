import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, MapPin, Search } from 'lucide-react';
import { Banner } from '@project/components/ui/banner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Disclosure } from '@project/components/ui/disclosure';
import { Input } from '@project/components/ui/input';
import { Loading } from '@project/components/ui/loading';
import { Skeleton } from '@project/components/ui/skeleton';
import { formatFullDay } from '../lib/dates';
import { getManholeHistory } from '../lib/manhole-history.functions';
import type { ManholeHistory, ManholeVisit } from '../lib/manhole-history.server';
import { isNodeId, looksLikePucId } from '../lib/structure-ids';
import { Field, fieldInputClass } from './field-controls';

const FIRST = 5;
const blocks = (count: number) => `${count.toLocaleString()} block${count === 1 ? '' : 's'}`;

/** "Take Down II · 6 blocks placed · 0 eaten". Bait eaten is what was left on an earlier visit, so it can be more than was placed. */
export function visitLine({ bait, placed, eaten }: ManholeVisit): string {
  if (!placed && !eaten) return 'No bait placed or eaten';
  return [placed ? bait : '', placed ? `${blocks(placed)} placed` : 'None placed', `${eaten ? blocks(eaten) : 'None'} eaten`].filter(Boolean).join(' · ');
}

export function lastBaitedLine(visits: ManholeVisit[]): string {
  const last = visits.find(visit => visit.placed > 0);
  if (!last) return 'Visited, but no bait placed on record.';
  return `Last baited ${formatFullDay(last.day)}: ${blocks(last.placed)}${last.bait ? ` of ${last.bait}` : ''}.`;
}

/** What the city has on record for one manhole. */
function PastBaiting({ nodeId }: { nodeId: string }) {
  const [all, setAll] = useState(false);
  // The city adds to its list days or weeks after a visit, so an answer stays good for the whole sitting.
  const history = useQuery({ queryKey: ['manhole-history', nodeId], queryFn: () => getManholeHistory({ data: { nodeId } }), staleTime: 60 * 60_000, retry: false });

  if (history.isPending) return <Loading label="Loading past baiting" className="space-y-2"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-5 w-1/2" /><Skeleton className="h-16 w-full" /></Loading>;
  if (history.isError) {
    return (
      <div className="space-y-3">
        <Banner tone="error">{history.error.message}</Banner>
        <Button type="button" variant="outline" className="h-11" onClick={() => history.refetch()}>Try again</Button>
      </div>
    );
  }
  return <HistoryResult history={history.data} all={all} onShowAll={() => setAll(true)} />;
}

function HistoryResult({ history, all, onShowAll }: { history: ManholeHistory; all: boolean; onShowAll: () => void }) {
  const { visits, street, spot, latitude, longitude, recordsThrough } = history;
  const through = recordsThrough && ` It has visits up to ${formatFullDay(recordsThrough)}.`;
  if (!visits.length) {
    return <p role="status" className="text-sm">No past baiting on record for node ID {history.nodeId}. <span className="text-muted-foreground">The city’s list doesn’t have every manhole, so Pestec may still have baited it.{through}</span></p>;
  }
  const mapUrl = latitude !== null && longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}` : '';
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div role="status" className="min-w-0">
          {street && <p className="break-words font-medium">{street}</p>}
          <p className="break-words">{lastBaitedLine(visits)}</p>
        </div>
        {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" aria-label={`Map: ${street}`} className="-my-2 -mr-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium text-primary hover:bg-muted"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />Map</a>}
      </div>
      <ul aria-label="Past visits, newest first" className="divide-y rounded-lg border">
        {visits.slice(0, all ? undefined : FIRST).map((visit, index) => (
          <li key={index} className="px-3 py-2">
            <p className="font-medium tabular-nums">{formatFullDay(visit.day)}</p>
            <p className="break-words text-muted-foreground">{visitLine(visit)}</p>
          </li>
        ))}
      </ul>
      {!all && visits.length > FIRST && <Button type="button" variant="outline" className="h-11" onClick={onShowAll}>Show all {visits.length} visits</Button>}
      <p className="text-xs text-muted-foreground">
        From the city’s open data.{through}{spot && ` The map shows the ${spot === 'corner' ? 'corner' : 'middle of the block'}, not the exact manhole.`}
      </p>
    </div>
  );
}

/** On a Pestec report: folded, and the city isn't asked until someone opens it. */
export function PastBaitingSection({ nodeId }: { nodeId: string }) {
  const [opened, setOpened] = useState(false);
  if (!isNodeId(nodeId)) return null;
  return (
    <Disclosure look="plain" className="mt-1" rowClassName="text-primary" label={<>Past baiting<span className="sr-only"> for node ID {nodeId.trim()}</span></>} onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
      {opened && <PastBaiting nodeId={nodeId.trim()} />}
    </Disclosure>
  );
}

export const nodeIdProblem = (value: string) => {
  if (!value.trim()) return 'Enter a node ID.';
  if (looksLikePucId(value)) return 'This looks like a PUC ID. The city’s baiting list only has node IDs.';
  return isNodeId(value) ? '' : 'A node ID has only numbers, for example 13160.';
};

export function ManholeLookupDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild><Button type="button" variant="outline" className="min-h-11 gap-2"><History className="h-4 w-4" aria-hidden="true" />Look up a manhole</Button></DialogTrigger>
      <DialogContent form>
        <DialogHeader>
          <DialogTitle>Look up a manhole</DialogTitle>
          <DialogDescription>See past baiting by the city’s contractor.</DialogDescription>
        </DialogHeader>
        <Lookup />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted when the dialog opens, so it always starts empty. */
function Lookup() {
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState('');
  const [nodeId, setNodeId] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = nodeIdProblem(value);
    setProblem(found);
    if (found) document.getElementById('manhole-node-id')?.focus();
    setNodeId(found ? '' : value.trim());
  };
  return (
    <div className="space-y-4">
      <form noValidate onSubmit={submit} className="space-y-3">
        <Field label="Node ID" htmlFor="manhole-node-id" hint="Numbers only, for example 13160." error={problem}>
          <Input id="manhole-node-id" inputMode="numeric" autoComplete="off" className={fieldInputClass} maxLength={20} value={value} onChange={event => { setValue(event.target.value); setProblem(''); }} />
        </Field>
        <Button type="submit" className="h-11 gap-2"><Search className="h-4 w-4" aria-hidden="true" />Look up</Button>
      </form>
      {nodeId && <section aria-label={`Past baiting for node ID ${nodeId}`} className="border-t pt-4"><PastBaiting key={nodeId} nodeId={nodeId} /></section>}
    </div>
  );
}
