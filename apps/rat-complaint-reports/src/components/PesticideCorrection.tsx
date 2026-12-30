import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Banner } from '@project/components/ui/banner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { amountText } from '../lib/pest-details';
import { appliedAtProblem, CORRECTION_REASONS, correctionProblem, isInPur, mayBeInPur, newPesticide, PESTICIDE_CHOICES, pesticideAnswer, pesticideProblem, pesticideRecords, removesApplication, type CorrectionReason } from '../lib/pesticide';
import { correctPesticideApplication } from '../lib/pesticide.functions';
import { cn } from '@project/components/lib/utils';
import { CopyNumber } from './CopyNumber';
import { CorrectionHistory } from './CorrectionHistory';
import { EditPencil } from './EditPencil';
import { ChoiceChips, Field, fieldInputClass, fieldTextareaClass } from './field-controls';
import { fromLocal, toLocal } from './MosquitoCorrection';
import { PesticideFields } from './PesticideFields';

type Applied = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number]['pesticides'][number];

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
// Says what the time is the time of. The report above has its own time, for when the mosquitoes were seen.
export const appliedTime = (value: string) => (Number.isFinite(Date.parse(value)) ? `Applied ${dateTime.format(new Date(value))}` : 'Time not recorded');

/** Each product applied, what was corrected, and a way for a supervisor to edit it until it is in PUR. */
export function PesticideList({ items, location, showTime = true, showPur = false, label = 'Pesticide applied', className }: { items: Applied[]; location: string; showTime?: boolean; /** Says which products are in PUR, when another on the report isn't. */ showPur?: boolean; label?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <ul aria-label={label} className={cn('grid gap-2 md:grid-cols-2', className)}>
      {items.map(item => (
        // One tile per product: side by side from 768px, stacked on a phone. The pencil sits at the top right of its tile.
        // The details and the history take the full width below, so a narrow phone does not squeeze them beside the button.
        <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] content-start items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm">
          <div className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 ${item.mistake ? 'text-muted-foreground' : 'font-medium'}`}>
            <span className={`min-w-0 break-words ${item.mistake ? 'line-through' : ''}`}>{item.product}, {amountText(item.amount, item.unit)}</span>
            {/* Bold words, not a pill: the line is already struck through, and a card keeps to two pills. */}
            {item.mistake && <Badge tone="strong">Entered by mistake</Badge>}
          </div>
          {item.canCorrect && <CorrectDialog item={item} location={location} />}
          {/* The number is typed into the state's site by hand, so it has a copy button. */}
          <p className="col-span-2 flex flex-wrap items-center gap-x-3 text-muted-foreground">
            <span className="inline-flex items-center">{item.registration ? <>EPA Reg. No. {item.registration}<CopyNumber value={item.registration} name="registration number" /></> : 'No registration number'}</span>
            {/* The card's top line gives the time once when every product shares it. */}
            {showTime && <span>{appliedTime(item.appliedAt)}</span>}
            {showPur && <span>{isInPur(item) ? 'Already in PUR' : 'Still to add to PUR'}</span>}
          </p>
          <div className="col-span-2"><CorrectionHistory items={item.corrections} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Opens the same form at the product details, for a product PUR won't take because its EPA registration number is missing. */
export function AddEpaNumber({ item, location }: { item: Applied; location: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button type="button" variant="outline" className="min-h-tap font-label text-label-md" aria-label={`Add EPA Reg. No.: ${item.product}, ${location}`}>Add EPA Reg. No.</Button></DialogTrigger>
      <DialogContent form className="max-h-[90dvh] overflow-y-auto">
        <CorrectForm item={item} startWith="Wrong product details" onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CorrectDialog({ item, location }: { item: Applied; location: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><EditPencil className="-my-1 -mr-2" tip="Edit product" label={`Edit product: ${[item.product, amountText(item.amount, item.unit), location].filter(Boolean).join(', ')}`} /></DialogTrigger>
      <DialogContent form className="max-h-[90dvh] overflow-y-auto">
        <CorrectForm item={item} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted when the dialog opens, so it always starts from the saved values. */
function CorrectForm({ item, startWith = '', onDone }: { item: Applied; startWith?: CorrectionReason | ''; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState(() => pesticideAnswer(item));
  // Starts unanswered, unless the button that opened it already says what was wrong.
  const [code, setCode] = useState<CorrectionReason | ''>(startWith);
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
    onSuccess: () => { toast.success('Pesticide updated.'); onDone(); },
    onError: error => toast.error(error instanceof Error ? error.message : 'The changes didn’t save.'),
    onSettled: () => Promise.all(['mosquitoReports', 'activityMap', 'review', 'locations'].map(name => queryClient.invalidateQueries({ queryKey: [name] }))),
  });
  const problem = (timeOnly ? appliedAtProblem(appliedAt) : code && !removes && pesticideProblem([answer])) || correctionProblem(code, note, removes);
  const [showProblem, setShowProblem] = useState(false);
  return (
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (problem || !code) setShowProblem(true); else save.mutate(code); }}>
      <DialogHeader>
        <DialogTitle>Edit pesticide record</DialogTitle>
        <DialogDescription>The old value stays in the record, with your name and reason.</DialogDescription>
      </DialogHeader>
      {mayBeInPur(item) && <Banner announce="off" className="p-md">This was marked as added to PUR before. If it is still on the state’s site, change it there too.</Banner>}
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
      {code && <Field label={code === 'Other' ? 'What was wrong' : 'Note (optional)'} htmlFor={`note-${item.id}`} count={{ current: note.length, max: 500 }}><Textarea id={`note-${item.id}`} className={fieldTextareaClass} rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></Field>}
      {showProblem && problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
      <DialogFooter>
        <Button type="button" variant="ghost" className="h-11" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</Button>
      </DialogFooter>
    </form>
  );
}
