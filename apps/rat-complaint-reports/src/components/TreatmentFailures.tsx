import { useEffect, useState } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ExternalLink, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Textarea } from '@project/components/ui/textarea';
import { formatDay } from '../lib/dates';
import { sortFailures, type TreatmentFailure } from '../lib/treatment-failures';
import { listTreatmentFailures, sendTreatmentFailureNotice, settleTreatmentFailure } from '../lib/treatment-failures.functions';
import { Field, fieldTextareaClass } from './field-controls';

const OUTCOMES = {
  sent: ['success', 'FYI sent to Pestec.'],
  already_sent: ['info', 'This notice was already sent or settled.'],
  no_recipient: ['error', 'Not sent. Add Pestec’s email address in Settings first.'],
  send_failed: ['error', 'The email didn’t send. Try again.'],
  test_inbox: ['info', 'Test mode is on, so this went to the test address. It still shows as waiting.'],
  sent_not_saved: ['warning', 'Pestec got the notice, but it still shows as waiting because the app couldn’t save it. Send it again later to update it. Pestec may get a second copy.'],
} as const;

/** Catch basins where Pestec's monthly treatment didn't work. Hidden when there are none. */
export const treatmentFailuresQuery = queryOptions({ queryKey: ['review', 'failures'], queryFn: () => listTreatmentFailures() });

export function TreatmentFailures() {
  const failures = useQuery(treatmentFailuresQuery);
  const loaded = Boolean(failures.data?.length);
  // The heading isn't there until this loads, so a link to it from another page can't scroll by itself.
  useEffect(() => {
    if (loaded && window.location.hash === '#treatment-failures') document.getElementById('treatment-failures')?.scrollIntoView();
  }, [loaded]);
  if (failures.isError) {
    return (
      <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm">
        Could not load treatment failures.
        <Button type="button" variant="outline" className="h-11" onClick={() => void failures.refetch()}>Try again</Button>
      </div>
    );
  }
  if (!failures.data?.length) return null;
  const { waiting, sent, settled } = sortFailures(failures.data);
  return (
    <section className="mb-6" aria-labelledby="treatment-failures">
      <h2 id="treatment-failures" className="scroll-mt-2 sm:scroll-mt-12 text-base font-semibold">Treatment failures ({waiting.length + sent.length})</h2>
      <p className="mb-2 text-sm text-muted-foreground">Larvae or pupae in catch basins Pestec treats every month. Each notice is a friendly FYI email. It doesn’t ask Pestec to treat again.</p>
      <ul className="space-y-2">{[...waiting, ...sent].map(item => <FailureCard key={item.activityId} item={item} />)}</ul>
      {settled.length > 0 && (
        <details className="group mt-2 rounded-lg border bg-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            Settled ({settled.length})
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="divide-y border-t px-4">
            {settled.map(item => <li key={item.activityId} className="break-words py-3 text-sm"><span className="font-medium">{item.location}</span> · {item.status}<span className="block text-muted-foreground">{[formatDay(item.dateObserved), item.resolutionNote].filter(Boolean).join(' · ')}</span></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

function FailureCard({ item }: { item: TreatmentFailure }) {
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
  const busy = send.isPending || settle.isPending;
  const noteId = `failure-note-${item.activityId}`;
  return (
    <li className="rounded-lg border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words font-semibold">{item.location}</h3>
        <Badge variant="outline">{waiting ? 'Waiting to send' : `FYI sent ${formatDay(item.sentDay)}`}</Badge>
        {item.correctedAfterSending && <Badge variant="outline">Corrected after sending</Badge>}
      </div>
      <p className="mt-1 break-words text-muted-foreground">{[item.exactSpot || 'No corner given', item.crossStreet && `Near ${item.crossStreet}`, item.zipCode].filter(Boolean).join(' · ')}</p>
      <p className="mt-1 break-words">{[`Seen ${formatDay(item.dateObserved)}`, item.lifeStages.join(', ') || 'Larvae', item.level, item.pesticide ? `We applied ${item.pesticide}` : 'No pesticide applied'].filter(Boolean).join(' · ')}</p>
      <p className="mt-1 text-muted-foreground">{[item.technicianName && `Logged by ${item.technicianName}`, !waiting && item.noticeNumber].filter(Boolean).join(' · ')}</p>
      {!item.stillFailure && <p className="mt-1 font-medium">The corrected answers no longer show a treatment failure. Mark it “Not a failure” to close it, and tell Pestec if they need to know.</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-4">
        {item.photos.map((photo, index) => <a key={photo.url} href={photo.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-link underline underline-offset-4">Photo {index + 1}</a>)}
        {!item.photos.length && <span className="py-3 text-muted-foreground">No photo</span>}
        {item.latitude !== null && item.longitude !== null && <a href={`https://www.google.com/maps/search/?api=1&query=${item.latitude},${item.longitude}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-link underline underline-offset-4">Map<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>}
      </div>
      {settling ? (
        <form className="mt-2 space-y-3 border-t pt-3" onSubmit={event => { event.preventDefault(); if (note.trim()) settle.mutate(); }}>
          <Field label={settling === 'Resolved' ? 'How was it resolved?' : 'Why isn’t it a failure?'} htmlFor={noteId}><Textarea id={noteId} className={fieldTextareaClass} rows={2} maxLength={1000} required value={note} onChange={event => setNote(event.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11" disabled={busy || !note.trim()}>{settle.isPending ? 'Saving…' : settling === 'Resolved' ? 'Mark resolved' : 'Mark not a failure'}</Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => setSettling(null)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {waiting
            ? <Button type="button" className="h-11" disabled={busy} onClick={() => send.mutate()}><Send className="mr-2 h-4 w-4" aria-hidden="true" />{send.isPending ? 'Sending…' : 'Send FYI to Pestec'}</Button>
            : <Button type="button" className="h-11" disabled={busy} onClick={() => setSettling('Resolved')}>Mark resolved</Button>}
          <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => setSettling('Not a failure')}>Not a failure</Button>
        </div>
      )}
    </li>
  );
}
