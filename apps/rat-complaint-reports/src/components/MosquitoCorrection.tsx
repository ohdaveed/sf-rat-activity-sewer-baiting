import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@project/components/lib/utils';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Input } from '@project/components/ui/input';
import { mosquitoFormProblem, toMosquitoForm, type MosquitoForm } from '../lib/mosquito-correction';
import { saveMosquitoCorrection, sendMissedMosquitoAlert } from '../lib/mosquito-correction.functions';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { EditPencil } from './EditPencil';
import { LIFE_STAGES, STANDING_WATER, STREET_SIDES, WATER_SOURCES } from '../lib/pest-details';
import { SIGN_LEVELS } from '../lib/sign-levels';
import { ChoiceChips, Field, fieldInputClass, MultiChips } from './field-controls';

type Report = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number];

/** An ISO time as the date and time box shows it, in the phone's own time zone. */
export const toLocal = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromLocal = (value: string) => (Number.isNaN(Date.parse(value)) ? '' : new Date(value).toISOString());

export function CorrectMosquitoReport({ report }: { report: Report }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><EditPencil className="-my-2 -mr-2" tip="Edit report" label={`Edit report: ${report.location}`} /></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <CorrectForm report={report} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Shown on a report whose alert email never went out. */
export function SendMissedAlert({ id, location, canSend, className }: { id: string; location: string; canSend: boolean; className?: string }) {
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: () => sendMissedMosquitoAlert({ data: { id } }),
    onSuccess: () => toast.success('Mosquito alert sent.'),
    onError: error => toast.error(error instanceof Error ? error.message : 'The alert didn’t send.'),
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mosquitoReports'] }),
      queryClient.invalidateQueries({ queryKey: ['pur', 'count'] }),
    ]),
  });
  return (
    <div className={cn('mt-3 flex flex-col gap-3 rounded-md border border-warning-foreground/25 bg-warning p-3 text-sm text-warning-foreground sm:flex-row sm:items-center sm:justify-between', className)}>
      <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Staff may not have been emailed about these mosquitoes.</p>
      {canSend && <Button type="button" variant="outline" className="h-11 shrink-0 text-foreground" aria-label={`Send mosquito alert: ${location}`} disabled={send.isPending} onClick={() => send.mutate()}>{send.isPending ? 'Sending…' : 'Send mosquito alert'}</Button>}
    </div>
  );
}

/** Mounted when the dialog opens, so it always starts from the saved answers. */
function CorrectForm({ report, onDone }: { report: Report; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { answers } = report;
  const [form, setForm] = useState<MosquitoForm>(() => toMosquitoForm(answers, STANDING_WATER.find(item => item === answers.standingWater) ?? '', SIGN_LEVELS.find(item => item === answers.level) ?? ''));
  // Kept from when the form opened. The list refreshes behind it, and saving must not pass for having seen someone else's change.
  const [seen] = useState(report.corrections.length);
  const [showProblem, setShowProblem] = useState(false);
  const change = (next: Partial<MosquitoForm>) => setForm(current => ({ ...current, ...next }));
  const id = (name: string) => `${name}-${report.id}`;
  const save = useMutation({
    mutationFn: () => {
      const { standingWater, level } = form;
      if (!standingWater || !level) throw new Error('Answer every question first.');
      return saveMosquitoCorrection({ data: { id: report.id, seen, answers: { ...form, standingWater, level } } });
    },
    onSuccess: ({ newFailure }) => { toast.success(newFailure ? 'Report updated. This is now a treatment failure, waiting in Review for a supervisor.' : 'Report updated.'); onDone(); },
    onError: error => toast.error(error instanceof Error ? error.message : 'The changes didn’t save.'),
    onSettled: () => Promise.all(['mosquitoReports', 'pur', 'activityMap', 'review', 'locations', 'complaints'].map(name => queryClient.invalidateQueries({ queryKey: [name] }))),
  });
  const problem = mosquitoFormProblem(form);
  return (
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (problem) setShowProblem(true); else save.mutate(); }}>
      <DialogHeader>
        <DialogTitle>Edit mosquito report</DialogTitle>
        <DialogDescription>The old answers stay in the record, with your name and the time. No email is sent. To change a pesticide, use the pencil beside it.</DialogDescription>
      </DialogHeader>
      <Field label="When were they seen?" htmlFor={id('seen')}>
        <Input id={id('seen')} type="datetime-local" className={fieldInputClass} value={toLocal(form.observedAt)} onChange={event => change({ observedAt: fromLocal(event.target.value) })} />
      </Field>
      <Field label="Is there standing water?">
        <ChoiceChips name="Is there standing water?" columns={3} options={STANDING_WATER} value={form.standingWater || null} onChange={standingWater => change({ standingWater })} />
      </Field>
      {form.standingWater === 'Yes' && (
        <Field label="Where is the standing water?" hint="Choose all that apply.">
          <MultiChips name="Where is the standing water?" options={WATER_SOURCES} value={form.waterSources} onChange={waterSources => change({ waterSources: WATER_SOURCES.filter(item => waterSources.includes(item)) })} />
          {form.waterSources.includes('Other') && <Input aria-label="Describe where the water is" className={fieldInputClass} value={form.waterOther} maxLength={300} onChange={event => change({ waterOther: event.target.value })} />}
        </Field>
      )}
      <Field label="Life stage" hint="Choose all that apply.">
        <MultiChips name="Life stage" options={LIFE_STAGES} value={form.lifeStages} onChange={lifeStages => change({ lifeStages: LIFE_STAGES.filter(item => lifeStages.includes(item)) })} />
      </Field>
      <Field label="How many?">
        <ChoiceChips name="How many?" columns={3} options={SIGN_LEVELS} value={form.level || null} onChange={level => change({ level })} />
      </Field>
      <Field label="Where exactly?" hint="Pestec sees this if it is a treatment failure.">
        <MultiChips name="Corner or side of the street" options={STREET_SIDES} value={form.sides} onChange={sides => change({ sides })} />
        <Input aria-label="Describe the spot" className={fieldInputClass} value={form.spotNote} maxLength={250} placeholder="Example: in front of the bus stop" onChange={event => change({ spotNote: event.target.value })} />
      </Field>
      {showProblem && problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</Button>
      </DialogFooter>
    </form>
  );
}
