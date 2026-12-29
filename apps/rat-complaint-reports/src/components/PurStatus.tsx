import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { isPurDue, lastPurMark, lastPurUndo, purTask, purTaskText } from '../lib/pesticide';
import { markPur } from '../lib/pesticide.functions';
import { AddEpaNumber } from './PesticideCorrection';
import { RichTooltip } from './RichTooltip';

type Applied = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number]['pesticides'][number];

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });

/** The list this sits in, which takes focus when the report leaves it. */
export const MOSQUITO_RESULTS_ID = 'mosquito-results';

/**
 * Whether the state's Pesticide Use Report (PUR) has this report's pesticide, and the one save that marks it.
 * The card draws the parts below in different places, so they share this.
 */
export function usePur(items: Applied[], location: string) {
  const queryClient = useQueryClient();
  // Where focus goes once the button that had it is gone: the card's heading.
  const place = useRef<HTMLHeadingElement & HTMLSpanElement>(null);
  const save = useMutation({
    mutationFn: (undo?: string) => markPur({ data: { records: items.map(item => ({ id: item.id, seen: item.corrections.length })), undo } }),
    onSuccess: ({ at, incomplete }, undo) => {
      if (incomplete) { toast.error('Only some of this report’s products saved. Try again.'); return; }
      // The report leaves the "To do in PUR" list once it's marked, so the message has its own Undo.
      if (undo) toast.success('PUR mark undone.');
      else if (!at) toast.info('Someone already marked this in PUR.');
      else toast.success('PUR mark saved.', { duration: 10_000, action: { label: 'Undo', onClick: () => save.mutate(at) } });
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'That didn’t save. Try again.'),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['mosquitoReports'] }),
        queryClient.invalidateQueries({ queryKey: ['pur', 'count'] }),
      ]);
      // The button that had focus is gone, and maybe its whole report. Keep the person's place.
      // The list redraws just after its data arrives, so this waits a moment for that.
      setTimeout(() => {
        if (document.activeElement === document.body) (place.current ?? document.getElementById(MOSQUITO_RESULTS_ID))?.focus({ preventScroll: true });
      }, 100);
    },
  });
  const tasks = items.map(item => ({ id: item.id, ...purTask(item), text: purTaskText(item) }));
  const last = lastPurMark(items);
  const undone = lastPurUndo(items);
  const due = tasks.some(item => isPurDue(item.task));
  const blocked = items.filter((_, index) => tasks[index]!.task === 'blocked');
  // Nothing from this report is in PUR yet, so the pesticide list already says what to add.
  const isNew = tasks.every(item => !item.inPur);
  return { save, place, location, tasks, last, undone, due, blocked, isNew, label: isNew ? 'Mark as added to PUR' : 'Mark as updated in PUR', earlier: (due && last ? 1 : 0) + (undone ? 1 : 0) };
}

type Pur = ReturnType<typeof usePur>;

/** The main button: last on the card, full width on a phone and at the bottom right from 768px. */
export function PurMarkButton({ pur, quiet = false, className }: { pur: Pur; quiet?: boolean; className?: string }) {
  if (!pur.due) return null;
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {/* Solid for a new entry, outlined for a change to one PUR already has, so the two don't look alike down a list. `quiet` outlines both, for a table where the
          status beside each row tells them apart and the solid button is the one for every selected row. */}
      <Button type="button" variant={pur.isNew && !quiet ? 'default' : 'outline'} className="min-h-tap flex-1 font-label text-label-md" disabled={pur.save.isPending} aria-label={`${pur.label}: ${pur.location}`} onClick={() => pur.save.mutate(undefined)}>{pur.save.isPending ? 'Saving…' : pur.label}</Button>
      <RichTooltip title="CDPR PUR tracking" description="Records that this pesticide use was entered in the state’s PUR site. Never edits the field report, and you can undo the mark." label="About CDPR PUR tracking" />
    </span>
  );
}

/** Takes back the last PUR mark. It never changes the report or what the technician edited. */
function PurUndo({ pur, words = 'Undo' }: { pur: Pur; words?: string }) {
  const { last } = pur;
  if (!last) return null;
  return <Button type="button" variant="link" className="min-h-tap min-w-tap justify-start px-0 font-label text-label-md text-link underline" disabled={pur.save.isPending} aria-label={`Undo PUR mark: ${pur.location}`} onClick={() => pur.save.mutate(last.at)}>{words}</Button>;
}

/** The yellow list of what to change on the state's site, for a report edited after it was marked. */
export function PurToChange({ pur, className }: { pur: Pur; className?: string }) {
  if (!pur.due || pur.isNew) return null;
  return (
    <div aria-busy={pur.save.isPending} className={cn('rounded-lg bg-warning p-3 font-body text-body-sm text-on-warning', className)}>
      <p className="flex items-center gap-1.5 font-label text-label-md font-medium">
        <span>What to change in PUR</span>
        <RichTooltip title="Edited after marking" description="A technician updated this report after it was marked in PUR. Update the matching entry on the state site, then mark updated." label="About edited PUR reports" />
      </p>
      <ul className="mt-1 list-disc space-y-1 break-words pl-5">
        {pur.tasks.map(item => item.text && <li key={item.id}>{item.text}</li>)}
      </ul>
    </div>
  );
}

/** What keeps a product out of PUR, and the way to fix it for whoever can. */
export function PurBlocked({ pur, technicianName, className }: { pur: Pur; technicianName: string; className?: string }) {
  if (!pur.blocked.length) return null;
  return (
    <ul aria-label="Missing EPA registration numbers" className={cn('space-y-sm font-body text-body-sm', className)}>
      {pur.blocked.map(item => (
        <li key={item.id} className="space-y-xs">
          <p className="break-words"><span className="font-medium">{item.product || 'This product'}</span> can’t go in PUR without an EPA registration number.</p>
          {item.canCorrect ? <AddEpaNumber item={item} location={pur.location} /> : <p className="text-muted-foreground">Ask {technicianName || 'the technician'} or a supervisor to add it.</p>}
        </li>
      ))}
    </ul>
  );
}

/** For a report with nothing applied, or whose pesticide was all entered by mistake and isn't in PUR, so its status is never blank. */
export function PurNotNeeded({ pur, olderPesticide, className }: { pur: Pur; olderPesticide: string; className?: string }) {
  if (pur.due || pur.blocked.length || pur.last) return null;
  return <p className={cn('font-body text-body-sm text-muted-foreground', className)}>{olderPesticide ? 'Logged with an older form, so it can’t be marked here. Check that it is in PUR.' : 'No PUR action needed'}</p>;
}

/** Who marked an up-to-date report, with Undo in view. */
export function PurDone({ pur, className }: { pur: Pur; className?: string }) {
  const { last } = pur;
  if (pur.due || !last) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 font-body text-body-sm', className)}>
      <p className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        <span><span className="font-medium">{pur.isNew ? 'Removed from PUR' : pur.blocked.length ? 'The rest was added to PUR' : 'Added to PUR'} </span><span className="tabular-nums text-muted-foreground">by {last.by} · {dateTime.format(new Date(last.at))}</span></span>
      </p>
      <PurUndo pur={pur} />
    </div>
  );
}

/** Earlier marks. The card folds these away with the field notes, so the one thing to do next stands alone. */
export function PurHistoryList({ pur, className }: { pur: Pur; className?: string }) {
  const { last, undone } = pur;
  if (!pur.earlier) return null;
  return (
    <ul aria-label="PUR history" className={cn('space-y-1 font-body text-body-sm tabular-nums', className)}>
      {pur.due && last && <li className="flex flex-wrap items-center gap-x-3"><span>Marked in PUR by {last.by} · {dateTime.format(new Date(last.at))}</span>{/* Among field notes, a bare Undo could read as undoing an edit. */}<PurUndo pur={pur} words="Undo PUR mark" /></li>}
      {undone && <li>A later mark was undone by {undone.by} · {dateTime.format(new Date(undone.at))}</li>}
    </ul>
  );
}
