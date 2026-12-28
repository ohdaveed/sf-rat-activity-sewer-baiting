import { useEffect, useRef, useState } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, ExternalLink, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@project/components/ui/dropdown-menu';
import { Textarea } from '@project/components/ui/textarea';
import { BackdatedPill } from './BackdatedPill';
import { formatDay } from '../lib/dates';
import { bulkFailed, bulkSummary, isDemoText, MAX_BULK_NOTICES, repeatMarks, type BulkOutcome, type BulkSummary, type RepeatMark } from '../lib/review-board';
import { sortFailures, stillToSend, type TreatmentFailure } from '../lib/treatment-failures';
import { listTreatmentFailures, sendTreatmentFailureNotice, settleTreatmentFailure } from '../lib/treatment-failures.functions';
import { Field, fieldTextareaClass } from './field-controls';
import { useDemoMode } from './queue-pestec';
import { repeatBasinsQuery } from './RepeatBasins';
import { RichTooltip } from './RichTooltip';
import { levelTone } from '../lib/status';

const OUTCOMES = {
  sent: ['success', 'Report sent to Pestec.'],
  already_sent: ['info', 'This report was already sent or settled.'],
  no_recipient: ['error', 'Not sent. Add Pestec’s email address in Settings first.'],
  send_failed: ['error', 'The email didn’t send. Try again.'],
  test_inbox: ['info', 'Test mode is on, so this went to the test address. It still shows as waiting.'],
  sent_not_saved: ['warning', 'Pestec got the report, but it still shows as waiting because the app couldn’t save it. Send it again later to update it. Pestec may get a second copy.'],
} as const;

/** Catch basins where Pestec's monthly treatment didn't work. */
export const treatmentFailuresQuery = queryOptions({ queryKey: ['review', 'failures'], queryFn: () => listTreatmentFailures(), staleTime: 30_000 });

// Short enough for three across on a small phone. Each row's Status says the rest.
const FILTERS = [['waiting', 'To send'], ['sent', 'Sent'], ['settled', 'Settled']] as const;
type Filter = (typeof FILTERS)[number][0];

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const mapUrl = (item: TreatmentFailure) => (item.latitude !== null && item.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${item.latitude},${item.longitude}` : '');
const whereText = (item: TreatmentFailure) => [item.exactSpot || 'No corner given', item.crossStreet && `Near ${item.crossStreet}`, item.zipCode].filter(Boolean).join(' · ');
const foundText = (item: TreatmentFailure) => item.lifeStages.join(', ') || 'Larvae';
const pesticideText = (item: TreatmentFailure) => (item.pesticide ? `We applied ${item.pesticide}` : 'No pesticide applied');

export function TreatmentFailures({ hideDemo = false }: { hideDemo?: boolean }) {
  const bar = useToastClearance();
  const queryClient = useQueryClient();
  const failures = useQuery(treatmentFailuresQuery);
  // Loaded for the Repeat catch basins tab anyway. The list still works if it fails.
  const basins = useQuery(repeatBasinsQuery);
  const { demoMode } = useDemoMode();
  const [picked, setPicked] = useState<Filter | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<BulkSummary | null>(null);
  // A second tap on Send while the first is still starting must not send everything twice.
  const running = useRef(false);
  const stopping = useRef(false);
  // Leaving the page stops after the report being sent. The rest stay waiting, where the supervisor will find them.
  useEffect(() => () => { stopping.current = true; }, []);

  if (failures.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-md rounded-lg border bg-surface p-lg font-body text-body-sm">
        Could not load treatment failures.
        <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" onClick={() => void failures.refetch()}>Try again</Button>
      </div>
    );
  }
  if (failures.isPending) return <div className="animate-pulse space-y-3" aria-label="Loading treatment failures"><div className="h-11 w-72 max-w-full rounded bg-muted" /><div className="h-40 rounded-lg bg-muted" /></div>;

  const lists = sortFailures(failures.data.filter(item => !hideDemo || !isDemoText(item.location)));
  const filter: Filter = picked ?? (lists.waiting.length || !lists.sent.length ? 'waiting' : 'sent');
  const rows = lists[filter];
  const marks = repeatMarks(basins.data ?? []);
  // A failure a correction took back has nothing to tell Pestec, so it is settled by hand, never sent.
  const tickable = lists.waiting.filter(stillToSend);
  const chosen = tickable.filter(item => selected.includes(item.activityId));
  const full = chosen.length >= MAX_BULK_NOTICES;
  const firstBatch = tickable.slice(0, MAX_BULK_NOTICES);
  const allTicked = firstBatch.length > 0 && firstBatch.every(item => selected.includes(item.activityId));
  const canTick = filter === 'waiting' && tickable.length > 0;
  const busy = progress !== null;

  const toggle = (id: string) => setSelected(current => (current.includes(id) ? current.filter(other => other !== id) : [...current, id]));

  const sendChosen = async () => {
    if (running.current) return;
    running.current = true;
    stopping.current = false;
    const queue = chosen.slice(0, MAX_BULK_NOTICES);
    const outcomes: BulkOutcome[] = [];
    setSummary(null);
    setProgress({ done: 0, total: queue.length });
    try {
      // One at a time, each its own email. One that fails never stops the rest.
      for (const item of queue) {
        if (stopping.current) break;
        let outcome: BulkOutcome;
        try {
          outcome = (await sendTreatmentFailureNotice({ data: { activityId: item.activityId } })).outcome;
        } catch (error) {
          console.error(`Notice ${item.noticeNumber} could not be sent.`, error);
          outcome = 'error';
        }
        outcomes.push(outcome);
        setProgress({ done: outcomes.length, total: queue.length });
        // Without an address every one of them would fail the same way.
        if (outcome === 'no_recipient') break;
      }
    } finally {
      // Only what didn't go out stays ticked, so trying again can't send the others twice.
      setSelected(queue.filter((_, index) => index >= outcomes.length || bulkFailed(outcomes[index])).map(item => item.activityId));
      setSummary(bulkSummary(outcomes, queue.length - outcomes.length));
      setProgress(null);
      running.current = false;
      await queryClient.invalidateQueries({ queryKey: ['review'] });
    }
  };

  return (
    <div>
      <h2 className="sr-only font-headline text-headline-sm">Treatment failures</h2>
      <div className="mb-md flex items-start gap-1.5">
        <p className="font-body text-body-sm text-muted-foreground">Larvae or pupae in catch basins Pestec treats every month. Send a report to let Pestec know. It doesn’t ask them to treat again.</p>
        <RichTooltip title="Notice vs new request" description="Alerts Pestec that larvae or pupae appeared after monthly treatment. It doesn’t ask them to treat again or open a baiting request." label="About treatment failures" />
      </div>

      <div role="group" aria-label="Show" className="mb-3 grid grid-cols-3 gap-xs rounded-lg border border-border bg-surface p-xs sm:inline-grid">
        {FILTERS.map(([id, label]) => (
          <button
            key={id} type="button" aria-pressed={filter === id} disabled={busy} onClick={() => setPicked(id)}
            className={`min-h-tap whitespace-nowrap rounded px-sm font-label text-label-md tabular-nums transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 sm:px-md ${filter === id ? 'bg-primary text-on-primary' : 'bg-surface text-foreground hover:bg-muted'}`}
          >{label} ({lists[id].length})</button>
        ))}
      </div>

      {summary && (
        <div role="status" className={`mb-md flex items-start gap-md rounded-lg p-lg font-body text-body-sm ${summary.tone === 'success' ? 'bg-success-soft text-success' : summary.tone === 'error' ? 'bg-destructive-soft text-destructive' : 'bg-warning text-warning-foreground'}`}>
          {summary.tone === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
          <div className="space-y-1 font-medium tabular-nums">{summary.lines.map(line => <p key={line}>{line}</p>)}</div>
        </div>
      )}

      {canTick && (
        <div className="mb-sm flex flex-wrap items-center justify-between gap-x-lg font-body text-body-sm">
          <label htmlFor="tick-all-failures" className="flex min-h-tap cursor-pointer items-center gap-md font-label text-label-md font-medium tabular-nums">
            <Checkbox
              id="tick-all-failures" className="h-6 w-6 rounded" disabled={busy} checked={allTicked}
              onCheckedChange={next => setSelected(next === true ? firstBatch.map(item => item.activityId) : [])}
            />
            {tickable.length > MAX_BULK_NOTICES ? `Tick the first ${MAX_BULK_NOTICES}` : `Tick all ${tickable.length}`}
          </label>
          <p className="font-label text-label-sm tabular-nums text-muted-foreground" aria-live="polite">{chosen.length > 0 ? `${chosen.length} ticked` : ''}{full && tickable.length > MAX_BULK_NOTICES ? `. Send up to ${MAX_BULK_NOTICES} at a time.` : ''}</p>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface p-2xl text-center font-body text-body-sm text-muted-foreground">
          {filter === 'waiting' ? 'No treatment failure is waiting to be sent.' : filter === 'sent' ? 'No sent report is waiting to be settled.' : 'Nothing has been settled yet.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-surface">
          <table className="block w-full text-left font-body text-body-sm lg:table">
            <caption className="sr-only">Treatment failures {filter === 'waiting' ? 'waiting to be sent' : filter === 'sent' ? 'sent and not settled' : 'settled'}</caption>
            <thead className="hidden border-b bg-muted font-label text-label-sm text-muted-foreground lg:table-header-group">
              <tr>
                {canTick && <th scope="col" className="w-12 px-2 py-2"><span className="sr-only">Send</span></th>}
                {['Location', 'Seen', 'Found', 'Level', 'Status'].map(heading => <th key={heading} scope="col" className="px-3 py-2 font-medium">{heading}</th>)}
                <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="block divide-y lg:table-row-group">
              {rows.map(item => (
                <FailureRow
                  key={item.activityId} item={item} mark={marks.get(item.activityId)} busy={busy}
                  tick={canTick ? { checked: selected.includes(item.activityId), disabled: !item.stillFailure || (full && !selected.includes(item.activityId)), onToggle: () => toggle(item.activityId) } : null}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {((filter === 'waiting' && chosen.length > 0) || busy) && (
        <div ref={bar} className="fixed left-[var(--nav-rail-w,0px)] right-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-surface px-lg py-md shadow-md">
          <div className="mx-auto flex max-w-6xl items-center gap-md">
            {progress ? (
              <>
                <p role="status" className="flex min-w-0 flex-1 items-center gap-sm font-label text-label-md font-medium tabular-nums"><Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />Sending {Math.min(progress.done + 1, progress.total)} of {progress.total}…</p>
                <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" onClick={() => { stopping.current = true; }}>Stop</Button>
              </>
            ) : (
              <Button type="button" className="min-h-tap w-full rounded font-label text-label-lg tabular-nums" onClick={() => setConfirming(true)}>
                <Send className="mr-2 h-4 w-4" aria-hidden="true" />Send {plural(chosen.length, 'report')} to Pestec
              </Button>
            )}
          </div>
        </div>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send {plural(chosen.length, 'report')} to Pestec?</AlertDialogTitle>
            <AlertDialogDescription>
              {chosen.length === 1 ? 'Pestec gets one email about this catch basin.' : `Pestec gets ${chosen.length} emails, one for each catch basin.`} An email can’t be taken back once it is sent.
              {demoMode && ' Test mode is on, so these go to the test address, not to Pestec, and still show as waiting afterwards.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-tap rounded font-label text-label-md">Cancel</AlertDialogCancel>
            <AlertDialogAction className="min-h-tap rounded font-label text-label-md tabular-nums" onClick={() => void sendChosen()}>Send {plural(chosen.length, 'report')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type Tick = { checked: boolean; disabled: boolean; onToggle: () => void };
const menuItemClass = 'min-h-tap cursor-pointer font-label text-label-md';

function FailureRow({ item, mark, busy: bulkBusy, tick }: { item: TreatmentFailure; mark: RepeatMark | undefined; busy: boolean; tick: Tick | null }) {
  const queryClient = useQueryClient();
  const [settling, setSettling] = useState<'Resolved' | 'Not a failure' | null>(null);
  const [note, setNote] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['review'] });
  const failed = (error: unknown) => toast.error(error instanceof Error ? error.message : 'That didn’t save. Try again.');
  const send = useMutation({
    mutationFn: () => sendTreatmentFailureNotice({ data: { activityId: item.activityId } }),
    onSuccess: ({ outcome }) => { const [kind, message] = OUTCOMES[outcome]; toast[kind](message); },
    onError: failed,
    onSettled: refresh,
  });
  const settle = useMutation({
    mutationFn: () => settleTreatmentFailure({ data: { activityId: item.activityId, status: settling!, note } }),
    onSuccess: () => { toast.success(settling === 'Resolved' ? 'Marked resolved.' : 'Marked not a failure.'); setSettling(null); },
    onError: failed,
    onSettled: refresh,
  });
  const waiting = item.status === 'Waiting';
  const open = waiting || item.status === 'Sent';
  const busy = bulkBusy || send.isPending || settle.isPending;
  const noteId = `failure-note-${item.activityId}`;
  const tickId = `failure-tick-${item.activityId}`;
  const map = mapUrl(item);
  const hasMenu = open || Boolean(map) || item.photos.length > 0 || Boolean(item.technicianName);
  // On a phone each row is a block, with the tick box in its own column.
  const cell = `${tick ? 'col-start-2 ' : ''}min-w-0 lg:table-cell lg:px-3 lg:py-2 lg:align-top`;
  const wideOnly = 'hidden lg:table-cell lg:px-3 lg:py-2 lg:align-top';

  return (
    <>
      <tr className={`grid gap-x-1 gap-y-1.5 p-md lg:table-row ${tick ? 'grid-cols-[2.75rem_minmax(0,1fr)]' : 'grid-cols-1'}`}>
        {tick && (
          <td className="col-start-1 row-start-1 lg:table-cell lg:px-sm lg:py-xs lg:align-top">
            <label htmlFor={tickId} className={`grid min-h-tap w-tap place-items-center ${tick.disabled || bulkBusy ? '' : 'cursor-pointer'}`}>
              <span className="sr-only">Send the report for {item.location}, seen {formatDay(item.dateObserved)}</span>
              <Checkbox id={tickId} className="h-6 w-6 rounded lg:h-5 lg:w-5" checked={tick.checked} disabled={tick.disabled || bulkBusy} onCheckedChange={tick.onToggle} />
            </label>
          </td>
        )}
        <th scope="row" className={`${cell} text-left font-normal lg:w-[30%]`}>
          <span className="block break-words font-label text-label-md font-semibold">{item.location}</span>
          <span className="block break-words font-body text-body-sm text-muted-foreground lg:text-label-sm">{whereText(item)}</span>
          <span className="mt-xs block break-words font-body text-body-sm tabular-nums lg:hidden">{[`Seen ${formatDay(item.dateObserved)}`, foundText(item), item.level, pesticideText(item)].filter(Boolean).join(' · ')}</span>
          {!item.stillFailure && <span className="mt-xs block font-medium">The corrected answers no longer show a treatment failure. Mark it “Not a failure” to close it, and tell Pestec if they need to know.</span>}
        </th>
        <td className={`${wideOnly} whitespace-nowrap tabular-nums`}>
          {formatDay(item.dateObserved) || '-'}
        </td>
        <td className={`${wideOnly} lg:min-w-44`}>
          {foundText(item)}
          <span className="block font-label text-label-sm text-muted-foreground">{pesticideText(item)}</span>
        </td>
        <td className={wideOnly}>{item.level ? <Badge tone={levelTone(item.level)}>{item.level}</Badge> : <span className="text-muted-foreground">Not recorded</span>}</td>
        <td className={cell}>
          <span className="flex flex-wrap gap-1.5">
            <Badge tone={item.status === 'Resolved' ? 'quiet' : 'plain'} className="tabular-nums">{waiting ? 'Waiting to send' : item.status === 'Sent' ? `Report sent ${formatDay(item.sentDay)}` : item.status}</Badge>
            {mark && <Badge tone={mark.confirmed ? 'danger' : 'caution'} className="tabular-nums">{mark.confirmed ? `Repeat, ${mark.times} times` : 'Possible repeat'}</Badge>}
            {item.backdated && <BackdatedPill />}
            {item.correctedAfterSending && <Badge tone="caution">Corrected after sending</Badge>}
          </span>
          {!open && item.resolutionNote && <span className="mt-xs block break-words font-label text-label-sm text-muted-foreground">{item.resolutionNote}</span>}
        </td>
        <td className={`${cell} lg:w-px lg:whitespace-nowrap`}>
          <div className="flex flex-wrap items-center gap-sm lg:flex-nowrap lg:justify-end">
            {waiting && <Button type="button" className="min-h-tap rounded font-label text-label-md" disabled={busy || !item.stillFailure} onClick={() => send.mutate()}><Send className="mr-2 h-4 w-4" aria-hidden="true" />{send.isPending ? 'Sending…' : 'Send report'}</Button>}
            {item.status === 'Sent' && <Button type="button" className="min-h-tap rounded font-label text-label-md" disabled={busy} onClick={() => setSettling('Resolved')}>Mark resolved</Button>}
            {hasMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" aria-label={`More for ${item.location}`}>More<ChevronDown className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {item.technicianName && <><DropdownMenuLabel className="font-normal text-muted-foreground">Logged by {item.technicianName}</DropdownMenuLabel><DropdownMenuSeparator /></>}
                  {open && <DropdownMenuItem className={menuItemClass} disabled={busy} onSelect={() => setSettling('Not a failure')}>Not a failure</DropdownMenuItem>}
                  {map && <DropdownMenuItem asChild className={menuItemClass}><a href={map} target="_blank" rel="noopener noreferrer">Open the map<ExternalLink className="ml-auto h-3.5 w-3.5" aria-hidden="true" /></a></DropdownMenuItem>}
                  {item.photos.map((photo, index) => <DropdownMenuItem key={photo.url} asChild className={menuItemClass}><a href={photo.url} target="_blank" rel="noopener noreferrer">Photo {index + 1}<ExternalLink className="ml-auto h-3.5 w-3.5" aria-hidden="true" /></a></DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </td>
      </tr>
      {settling && (
        <tr className="block border-t-0 lg:table-row">
          <td colSpan={tick ? 7 : 6} className="block px-md pb-md lg:table-cell lg:px-md">
            <form className="max-w-2xl space-y-md rounded-lg bg-muted p-md" onSubmit={event => { event.preventDefault(); if (note.trim()) settle.mutate(); }}>
              <Field label={`${item.location}: ${settling === 'Resolved' ? 'how was it resolved?' : 'why isn’t it a failure?'}`} htmlFor={noteId}><Textarea id={noteId} className={fieldTextareaClass} rows={2} maxLength={1000} required autoFocus value={note} onChange={event => setNote(event.target.value)} /></Field>
              <div className="flex flex-wrap gap-sm">
                <Button type="submit" className="min-h-tap rounded font-label text-label-md" disabled={busy || !note.trim()}>{settle.isPending ? 'Saving…' : settling === 'Resolved' ? 'Mark resolved' : 'Mark not a failure'}</Button>
                <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" onClick={() => setSettling(null)}>Cancel</Button>
              </div>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}
