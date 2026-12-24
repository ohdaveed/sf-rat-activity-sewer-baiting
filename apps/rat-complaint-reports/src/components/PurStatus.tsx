import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { purStatus } from '../lib/pesticide';
import { markAddedToPur } from '../lib/pesticide.functions';

type Applied = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number]['pesticides'][number];

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });

/** Whether this report's pesticide has been entered in the state's Pesticide Use Report, and the button that says so. */
export function PurStatus({ items, location }: { items: Applied[]; location: string }) {
  const queryClient = useQueryClient();
  const mark = useMutation({
    mutationFn: (added: boolean) => markAddedToPur({ data: { records: items.map(item => ({ id: item.id, seen: item.corrections.length })), added } }),
    onSuccess: (_, added) => { toast.success(added ? 'Marked as added to PUR.' : 'No longer marked as added to PUR.'); },
    onError: error => toast.error(error instanceof Error ? error.message : 'That didn’t save. Try again.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['mosquitoReports'] }),
  });
  const status = purStatus(items);
  if (!status) return null;
  const when = [status.by, status.at && dateTime.format(new Date(status.at))].filter(Boolean).join(' · ');
  if (status.state === 'added') {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 text-sm">
        <p className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" /><span><span className="font-medium">Added to PUR</span> <span className="text-muted-foreground">{when}</span></span></p>
        <Button type="button" variant="ghost" className="h-11" disabled={mark.isPending} aria-label={`Undo added to PUR for ${location}`} onClick={() => mark.mutate(false)}>Undo</Button>
      </div>
    );
  }
  const corrected = status.state === 'corrected';
  const label = corrected ? 'Mark as updated in PUR' : 'Mark as added to PUR';
  return (
    <div className="mt-3 space-y-2">
      {corrected && <p className="text-sm font-medium">Corrected since it was added to PUR ({when}). Update it there too.</p>}
      <Button type="button" className="h-11" disabled={mark.isPending} aria-label={`${label}: ${location}`} onClick={() => mark.mutate(true)}>{mark.isPending ? 'Saving…' : label}</Button>
    </div>
  );
}
