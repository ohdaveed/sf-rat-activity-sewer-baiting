import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { lastPurMark, lastPurUndo, purTask, purTaskText } from '../lib/pesticide';
import { markPur } from '../lib/pesticide.functions';

type Applied = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number]['pesticides'][number];

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });

/** The list this sits in, which takes focus when the report leaves it. */
export const MOSQUITO_RESULTS_ID = 'mosquito-results';

/**
 * Whether the state's Pesticide Use Report (PUR) has this report's pesticide, and the button that says so.
 * `blocked` says why it can't be marked yet. The button is then switched off, with the reason above it.
 */
export function PurStatus({ items, location, blocked }: { items: Applied[]; location: string; blocked?: string }) {
  const queryClient = useQueryClient();
  const section = useRef<HTMLElement>(null);
  const save = useMutation({
    mutationFn: (undo?: string) => markPur({ data: { records: items.map(item => ({ id: item.id, seen: item.corrections.length })), undo } }),
    onSuccess: ({ at }, undo) => {
      // The report leaves the "Still to enter in PUR" list once it's marked, so the message has its own Undo.
      if (undo) toast.success('PUR mark undone.');
      else if (!at) toast.info('Someone already marked this in PUR.');
      else toast.success('PUR mark saved.', { duration: 10_000, classNames: { actionButton: '!h-11 !px-4 !text-sm !bg-primary !text-primary-foreground' }, action: { label: 'Undo', onClick: () => save.mutate(at) } });
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'That didn’t save. Try again.'),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mosquitoReports'] });
      // The button that had focus is gone, and maybe its whole report. Keep the person's place.
      // The list redraws just after its data arrives, so this waits a moment for that.
      setTimeout(() => {
        if (document.activeElement === document.body) (section.current ?? document.getElementById(MOSQUITO_RESULTS_ID))?.focus({ preventScroll: true });
      }, 100);
    },
  });
  const tasks = items.map(item => ({ id: item.id, ...purTask(item), text: purTaskText(item) }));
  const last = lastPurMark(items);
  const undone = lastPurUndo(items);
  const due = tasks.some(item => item.task !== 'none');
  if (!due && !last) return null;
  // Nothing from this report is in PUR yet, so the list above already says what to add.
  const isNew = tasks.every(item => !item.inPur);
  const label = isNew ? 'Mark as added to PUR' : 'Mark as updated in PUR';
  const undo = last && <Button type="button" variant="link" className="h-11 min-w-11 justify-start px-0 text-link underline" disabled={save.isPending} aria-label={`Undo PUR mark: ${location}`} onClick={() => save.mutate(last.at)}>Undo</Button>;
  const earlier = (due && last ? 1 : 0) + (undone ? 1 : 0);
  return (
    <section ref={section} tabIndex={-1} aria-label={`PUR for ${location}`} aria-busy={save.isPending} className="mt-3 space-y-2 text-sm outline-none">
      {due && !isNew && (
        <div className="rounded-lg bg-warning p-3 text-warning-foreground">
          <p className="font-medium">PUR needs updating</p>
          <ul className="mt-1 list-disc space-y-1 break-words pl-5">
            {tasks.map(item => item.text && <li key={item.id}>{item.text}</li>)}
          </ul>
        </div>
      )}
      {due && blocked && <p className="rounded-lg bg-destructive-soft p-3 text-destructive"><span className="font-medium">Can’t be marked yet.</span> {blocked}</p>}
      {due && <Button type="button" className="h-11" disabled={save.isPending || Boolean(blocked)} aria-label={`${label}: ${location}`} onClick={() => save.mutate(undefined)}>{save.isPending ? 'Saving…' : label}</Button>}
      {!due && last && (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span><span className="font-medium">{isNew ? 'Removed from PUR' : 'Added to PUR'} </span><span className="text-muted-foreground">{last.by} · {dateTime.format(new Date(last.at))}</span></span>
          </p>
          {undo}
        </div>
      )}
      {/* Earlier marks stay out of the way, so the one thing to do next stands alone. */}
      {earlier > 0 && (
        <details className="text-muted-foreground">
          <summary className="cursor-pointer py-3">PUR history ({earlier})</summary>
          <ul className="space-y-1 pb-2">
            {due && last && <li className="flex flex-wrap items-center gap-x-3"><span>Last marked: {last.by} · {dateTime.format(new Date(last.at))}</span>{undo}</li>}
            {undone && <li>Mark undone: {undone.by} · {dateTime.format(new Date(undone.at))}</li>}
          </ul>
        </details>
      )}
    </section>
  );
}
