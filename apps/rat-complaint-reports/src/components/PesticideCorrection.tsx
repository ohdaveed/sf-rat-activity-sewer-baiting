import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { amountText } from '../lib/pest-details';
import { appliedAtProblem, CORRECTION_REASONS, correctionProblem, newPesticide, PESTICIDE_CHOICES, pesticideAnswer, pesticideProblem, pesticideRecords, removesApplication, type CorrectionReason } from '../lib/pesticide';
import { correctPesticideApplication } from '../lib/pesticide.functions';
import { CorrectionHistory } from './CorrectionHistory';
import { ChoiceChips, Field, fieldInputClass, fieldTextareaClass } from './field-controls';
import { fromLocal, toLocal } from './MosquitoCorrection';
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
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${item.mistake ? 'text-muted-foreground' : 'font-medium'}`}>
              <span className={item.mistake ? 'line-through' : undefined}>{item.product}, {amountText(item.amount, item.unit)}</span>
              {item.mistake && <Badge tone="danger">Entered by mistake</Badge>}
            </div>
            <p className="text-muted-foreground">{[item.registration ? `Reg. No. ${item.registration}` : 'No registration number', showTime(item.appliedAt)].filter(Boolean).join(' · ')}</p>
          </div>
          {item.canCorrect && <CorrectDialog item={item} />}
          <CorrectionHistory items={item.corrections} />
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
  // Starts unanswered: nobody has said what was wrong yet.
  const [code, setCode] = useState<CorrectionReason | ''>('');
  // Kept from when the form opened, so a refresh behind it can't hide someone else's change.
  const [seen] = useState(item.corrections.length);
  const [note, setNote] = useState('');
  // A duplicate, or an application that never happened, is taken out. It keeps its values.
  const removes = code !== '' && removesApplication(code);
  const timeOnly = code === 'Wrong date or time';
  const [appliedAt, setAppliedAt] = useState(() => fromLocal(toLocal(item.appliedAt)));
  const applied = removes ? null : pesticideRecords([answer])[0] ?? null;
  const save = useMutation({
    mutationFn: (reason: CorrectionReason) => correctPesticideApplication({ data: { id: item.id, seen, code: reason, note, ...(timeOnly ? { appliedAt } : { applied }) } }),
    onSuccess: () => { toast.success('Correction saved.'); onDone(); },
    onError: error => toast.error(error instanceof Error ? error.message : 'The correction didn’t save.'),
    onSettled: () => Promise.all(['mosquitoReports', 'activityMap', 'review', 'locations'].map(name => queryClient.invalidateQueries({ queryKey: [name] }))),
  });
  const problem = (timeOnly ? appliedAtProblem(appliedAt) : code && !removes && pesticideProblem([answer])) || correctionProblem(code, note, removes);
  const [showProblem, setShowProblem] = useState(false);
  return (
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (problem || !code) setShowProblem(true); else save.mutate(code); }}>
      <DialogHeader>
        <DialogTitle>Correct pesticide record</DialogTitle>
        <DialogDescription>The old value stays in the record, with your name and reason.</DialogDescription>
      </DialogHeader>
      <Field label="What was wrong?">
        <ChoiceChips<CorrectionReason> name="What was wrong?" options={CORRECTION_REASONS} value={code || null} onChange={setCode} />
      </Field>
      {removes && <p className="text-sm text-muted-foreground">This takes the application out of the count for the state. The record stays, crossed out.</p>}
      {timeOnly && (
        <Field label="Date and time applied" htmlFor={`applied-${item.id}`}>
          <Input id={`applied-${item.id}`} type="datetime-local" className={fieldInputClass} max={toLocal(new Date().toISOString())} value={toLocal(appliedAt)} onChange={event => setAppliedAt(fromLocal(event.target.value))} />
        </Field>
      )}
      {code && !removes && !timeOnly && (
        <>
          {code !== 'Wrong amount' && (
            <Field label="Product">
              <ChoiceChips name="Product" options={PESTICIDE_CHOICES} value={answer.product} onChange={product => setAnswer(current => (product === current.product ? current : { ...newPesticide(product, []), amount: current.amount }))} />
            </Field>
          )}
          <PesticideFields item={answer} id={`correct-${item.id}`} onChange={next => setAnswer(current => ({ ...current, ...next }))} />
        </>
      )}
      {code && <Field label={code === 'Other' ? 'What was wrong' : 'Note (optional)'} htmlFor={`note-${item.id}`}><Textarea id={`note-${item.id}`} className={fieldTextareaClass} rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></Field>}
      {showProblem && problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save correction'}</Button>
      </DialogFooter>
    </form>
  );
}
