import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Textarea } from '@project/components/ui/textarea';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { newPesticide, PESTICIDE_CHOICES, pesticideAnswer, pesticideProblem, pesticideRecords } from '../lib/pesticide';
import { correctPesticideApplication } from '../lib/pesticide.functions';
import { ChoiceChips, Field, fieldTextareaClass, ToggleRow } from './field-controls';
import { PesticideFields } from './PesticideFields';

type Applied = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number]['pesticides'][number];

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
const showTime = (value: string) => (Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : 'Time not recorded');

/** Each product applied, what was corrected, and a way to correct it. */
export function PesticideList({ items }: { items: Applied[] }) {
  if (!items.length) return null;
  return (
    <ul aria-label="Pesticide applied" className="mt-3 divide-y rounded-md border">
      {items.map(item => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-sm">
          <div className="min-w-0">
            <p className={item.mistake ? 'line-through' : 'font-medium'}>{item.product}, {[item.amount, item.unit].filter(Boolean).join(' ')}</p>
            <p className="text-muted-foreground">{[item.mistake && 'Entered by mistake', item.registration ? `Reg. No. ${item.registration}` : 'No registration number', showTime(item.appliedAt)].filter(Boolean).join(' · ')}</p>
          </div>
          {item.canCorrect && <CorrectDialog item={item} />}
          {item.corrections.length > 0 && (
            <details className="w-full">
              <summary className="cursor-pointer py-3 text-muted-foreground">Corrected {item.corrections.length === 1 ? 'once' : `${item.corrections.length} times`}</summary>
              <ol className="space-y-2 pb-2">
                {item.corrections.map(change => <li key={change.at} className="break-words">{change.was} → {change.now}<span className="block text-muted-foreground">{change.reason} · {change.by} · {showTime(change.at)}</span></li>)}
              </ol>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function CorrectDialog({ item }: { item: Applied }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button type="button" variant="outline" className="h-11" aria-label={`Correct ${item.product}`}>Correct</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <CorrectForm item={item} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted when the dialog opens, so it always starts from the saved values. */
function CorrectForm({ item, onDone }: { item: Applied; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState(() => pesticideAnswer(item));
  const [mistake, setMistake] = useState(item.mistake);
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () => correctPesticideApplication({ data: { id: item.id, seen: item.corrections.length, applied: mistake ? null : pesticideRecords([answer])[0], reason } }),
    onSuccess: () => { toast.success('Correction saved.'); onDone(); },
    onError: error => toast.error(error instanceof Error ? error.message : 'The correction didn’t save.'),
    onSettled: () => Promise.all(['mosquitoReports', 'activityMap', 'review', 'locations'].map(name => queryClient.invalidateQueries({ queryKey: [name] }))),
  });
  const problem = (!mistake && pesticideProblem([answer])) || (!reason.trim() && 'Say why you are changing this.') || '';
  const [showProblem, setShowProblem] = useState(false);
  return (
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (problem) setShowProblem(true); else save.mutate(); }}>
      <DialogHeader>
        <DialogTitle>Correct pesticide record</DialogTitle>
        <DialogDescription>The old value stays in the record, with your name and reason.</DialogDescription>
      </DialogHeader>
      <ToggleRow id={`mistake-${item.id}`} label="Entered by mistake, nothing was applied" checked={mistake} onChange={setMistake} />
      {!mistake && (
        <>
          <Field label="Product">
            <ChoiceChips name="Product" options={PESTICIDE_CHOICES} value={answer.product} onChange={product => setAnswer(current => (product === current.product ? current : { ...newPesticide(product, []), amount: current.amount }))} />
          </Field>
          <PesticideFields item={answer} id={`correct-${item.id}`} onChange={next => setAnswer(current => ({ ...current, ...next }))} />
        </>
      )}
      <Field label="Reason" htmlFor={`reason-${item.id}`}><Textarea id={`reason-${item.id}`} className={fieldTextareaClass} rows={2} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></Field>
      {showProblem && problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save correction'}</Button>
      </DialogFooter>
    </form>
  );
}
