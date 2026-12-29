import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Textarea } from '@project/components/ui/textarea';
import type { BaitingRequestDetail } from '../lib/baiting.types';
import { noMoreTreatment } from '../lib/pestec-staff.functions';
import { leftOutText, MAX_MESSAGE, requestAgainSchema, WHATS_DIFFERENT } from '../lib/request-again';
import { SENT_NOT_SAVED } from '../lib/baiting-logic';
import { sendRequestAgain } from '../lib/source-request.functions';
import { Field, FieldError, fieldTextareaClass } from './field-controls';
import { Checkbox } from '@project/components/ui/checkbox';

const optionClass = 'flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring';
const linkClass = 'inline-flex min-h-11 items-center font-mono font-semibold text-link underline underline-offset-2';

/** The requests before and after this one, and what a supervisor can do about places Pestec didn't bait. */
export function RequestAgain({ detail }: { detail: BaitingRequestDetail }) {
  const { previousRequest, nextRequest, askAgain, canSettle } = detail;
  if (!previousRequest && !nextRequest && !askAgain && !canSettle) return null;
  const count = askAgain?.places.filter(place => place.sure).length ?? 0;
  return (
    <div className="space-y-2 border-t pt-4 text-sm">
      {previousRequest && <p>Second request for <RequestLink {...previousRequest} /></p>}
      {nextRequest && <p>{nextRequest.sent ? 'Asked again on' : 'Second request, not sent to Pestec yet:'} <RequestLink {...nextRequest} /></p>}
      {(askAgain || canSettle) && (
        <>
          <h3 className="font-semibold">{count ? `${count} location${count === 1 ? '' : 's'} not baited` : 'Not everything was baited'}</h3>
          <div className="flex flex-wrap gap-2">
            {askAgain && <AskAgainButton detail={detail} askAgain={askAgain} />}
            {canSettle && <SettleButton detail={detail} />}
          </div>
        </>
      )}
    </div>
  );
}

const RequestLink = ({ id, requestNumber }: { id: string; requestNumber: string }) =>
  <Link to="/baiting-requests/$id" params={{ id }} className={linkClass}>{requestNumber || 'this request'}</Link>;

function AskAgainButton({ detail, askAgain }: { detail: BaitingRequestDetail; askAgain: NonNullable<BaitingRequestDetail['askAgain']> }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  return (
    <Dialog open={open} onOpenChange={next => { if (!sending) setOpen(next); }}>
      <DialogTrigger asChild><Button type="button" className="h-11"><RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />Request again</Button></DialogTrigger>
      <DialogContent form className="max-h-[90dvh] overflow-y-auto"><AskAgainForm detail={detail} askAgain={askAgain} onSending={setSending} onDone={() => setOpen(false)} /></DialogContent>
    </Dialog>
  );
}

/** Mounted when the dialog opens, so it always starts fresh. */
function AskAgainForm({ detail, askAgain, onSending, onDone }: { detail: BaitingRequestDetail; askAgain: NonNullable<BaitingRequestDetail['askAgain']>; onSending: (sending: boolean) => void; onDone: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Kept from when the form opened, so a refresh behind it can't change what the supervisor is looking at.
  const [places] = useState(askAgain.places);
  const [placeIds, setPlaceIds] = useState(() => places.filter(place => place.sure).map(place => place.id));
  const [different, setDifferent] = useState('');
  const [differentNote, setDifferentNote] = useState('');
  const [message, setMessage] = useState(askAgain.message);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  /** Which answer needs fixing, and why. The message goes under that question. */
  const [problem, setProblem] = useState<{ field: 'places' | 'different' | 'note' | 'message'; message: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { if (problem) formRef.current?.querySelector<HTMLElement>(`[data-ask="${problem.field}"] :is(input, textarea, [role="checkbox"])`)?.focus(); }, [problem]);
  const problemAt = (field: NonNullable<typeof problem>['field']) => (problem?.field === field ? problem.message : undefined);
  const id = (name: string) => `again-${name}-${detail.id}`;
  const number = detail.requestNumber || 'This request';
  const leftOut = placeIds.length ? leftOutText(places.filter(place => !placeIds.includes(place.id)).map(place => place.label)) : '';

  const send = useMutation({
    mutationFn: (data: Parameters<typeof sendRequestAgain>[0]['data']) => sendRequestAgain({ data }),
    onMutate: () => onSending(true),
    onSuccess: async result => {
      if (result.sent) toast.success(`Request ${result.requestNumber} emailed to Pestec.`);
      else if (result.deliveryReason === 'test_inbox') toast.info('Sent to the test address only. Nothing went to Pestec.');
      else if (result.deliveryReason === 'no_recipient') toast.warning(`${result.requestNumber} is saved but not sent. Add a Pestec recipient in Settings, then send it from its page.`);
      else if (result.deliveryReason === 'sent_not_saved') toast.warning(SENT_NOT_SAVED);
      else toast.warning(`${result.requestNumber} is saved, but the email did not go through. Send it again from its page.`);
      onDone();
      await navigate({ to: '/baiting-requests/$id', params: { id: result.id } });
      await queryClient.invalidateQueries();
    },
    onError: failure => {
      const text = failure instanceof Error ? failure.message : 'Could not send this request. Try again.';
      setError(text);
      if (text.includes('Tick the box')) setNeedsConfirm(true);
    },
    onSettled: () => onSending(false),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (send.isPending) return;
    setError('');
    if (places.length && !placeIds.length) { setProblem({ field: 'places', message: 'Choose at least one location.' }); return; }
    const input = requestAgainSchema.safeParse({ requestId: detail.id, placeIds, different, differentNote: different === 'Other' ? differentNote : undefined, confirmOpen, additionalInformation: message });
    if (input.success) { setProblem(null); send.mutate(input.data); return; }
    const issue = input.error.issues[0];
    const text = issue?.message ?? 'Check your answers and try again.';
    const field = ({ placeIds: 'places', different: 'different', differentNote: 'note', additionalInformation: 'message' } as const)[String(issue?.path[0])];
    setProblem(field ? { field, message: text } : null);
    if (!field) setError(text);
  };

  return (
    <form ref={formRef} className="min-w-0 space-y-4" onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Ask Pestec again?</DialogTitle>
        <DialogDescription>This makes a new request for the locations you choose.{detail.pestecStatus === 'Could not treat' && ` ${number} closes when the new one is sent.`}</DialogDescription>
      </DialogHeader>
      {places.length > 0 && (
        <fieldset data-ask="places" className="min-w-0" aria-describedby={problemAt('places') && id('places-error')}>
          <legend className="mb-1.5 text-sm font-semibold">Locations to treat again</legend>
          <div className="divide-y rounded-lg border bg-background">
            {places.map(place => (
              <label key={place.id} className={optionClass}>
                <Checkbox checked={placeIds.includes(place.id)} onCheckedChange={next => { setProblem(null); setPlaceIds(current => (next === true ? [...current, place.id] : current.filter(item => item !== place.id))); }} />
                <span className="min-w-0">
                  <span className="block break-words font-medium">{place.label}</span>
                  {!place.sure && <span className="block text-xs text-muted-foreground">Pestec’s report doesn’t clearly match this location. Check before you send it again.</span>}
                </span>
              </label>
            ))}
          </div>
          {problemAt('places') && <FieldError id={id('places-error')} className="mt-1.5">{problemAt('places')}</FieldError>}
          <p role="status" className="text-sm font-medium [&:not(:empty)]:mt-2">{leftOut}</p>
        </fieldset>
      )}
      <fieldset data-ask="different" className="min-w-0" aria-describedby={problemAt('different') && id('different-error')}>
        <legend className="mb-1 text-sm font-semibold">What’s different this time?</legend>
        <p className="mb-1.5 text-xs text-muted-foreground">Required. Pestec sees this.</p>
        <div className="divide-y rounded-lg border bg-background">
          {WHATS_DIFFERENT.map(option => (
            <label key={option} className={optionClass}>
              <input type="radio" name={id('different')} value={option} required className="h-5 w-5 shrink-0 accent-primary" checked={different === option} onChange={() => { setProblem(null); setDifferent(option); }} />
              <span className="font-medium">{option}</span>
            </label>
          ))}
        </div>
        {problemAt('different') && <FieldError id={id('different-error')} className="mt-1.5">{problemAt('different')}</FieldError>}
      </fieldset>
      {different === 'Other' && <div data-ask="note"><Field label="Describe what’s different" htmlFor={id('note')} hint="Required. Pestec sees this." error={problemAt('note')}><Textarea id={id('note')} rows={2} required maxLength={1000} className={fieldTextareaClass} value={differentNote} onChange={event => { setProblem(null); setDifferentNote(event.target.value); }} /></Field></div>}
      <div data-ask="message"><Field label="Message to Pestec" htmlFor={id('message')} error={problemAt('message')} hint="Leave out residents’ names and contact details."><Textarea id={id('message')} rows={5} maxLength={MAX_MESSAGE} className={fieldTextareaClass} value={message} onChange={event => { setProblem(null); setMessage(event.target.value); }} /></Field></div>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      {needsConfirm && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <Checkbox checked={confirmOpen} onCheckedChange={next => setConfirmOpen(next === true)} />
          Send another anyway
        </label>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" className="h-11" disabled={send.isPending} onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11" disabled={send.isPending}>{send.isPending ? 'Sending…' : 'Send to Pestec'}</Button>
      </DialogFooter>
    </form>
  );
}

function SettleButton({ detail }: { detail: BaitingRequestDetail }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const settle = useMutation({
    mutationFn: () => noMoreTreatment({ data: { requestId: detail.id, reason: reason.trim() } }),
    onSuccess: async () => { await queryClient.invalidateQueries(); setOpen(false); toast.success('Saved. No more treatment needed.'); },
    onError: failure => setError(failure instanceof Error ? failure.message : 'Could not save this. Try again.'),
  });
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (settle.isPending) return;
    setError('');
    setMissing(!reason.trim());
    if (reason.trim()) settle.mutate();
    else field.current?.focus();
  };
  const reasonId = `settle-reason-${detail.id}`;
  return (
    <Dialog open={open} onOpenChange={next => { if (!settle.isPending) setOpen(next); }}>
      <DialogTrigger asChild><Button type="button" variant="outline" className="h-11"><CircleCheck className="mr-1.5 h-4 w-4" aria-hidden="true" />No more treatment needed</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form className="min-w-0 space-y-4" onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>No more treatment needed?</DialogTitle>
            <DialogDescription>The locations Pestec didn’t bait come off the list of unfinished work. {detail.requestNumber || 'The request'} stays Treated.</DialogDescription>
          </DialogHeader>
          <Field label="Why is no more treatment needed?" htmlFor={reasonId} hint="Required. Pestec doesn’t see this." error={missing ? 'Say why no more treatment is needed.' : undefined}><Textarea ref={field} id={reasonId} rows={3} required maxLength={1000} className={fieldTextareaClass} value={reason} onChange={event => { setReason(event.target.value); setMissing(false); }} /></Field>
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" className="h-11" disabled={settle.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" className="h-11" disabled={settle.isPending}>{settle.isPending ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
