import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { tableHeadClass } from '@project/components/lib/choice-styles';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import type { listMosquitoReports } from '../lib/mosquito-reports.functions';
import { sfDateTime } from '../lib/activity-row';
import { amountText } from '../lib/pest-details';
import { isInPur, isPartlyInPur, PUR_MARK_MAX, purStatus, purTask } from '../lib/pesticide';
import { markPur } from '../lib/pesticide.functions';
import { canCopyForPur, pasteRows, purCells, purRowsText, siteText } from '../lib/pur-log';
import { PUR_BADGES } from '../lib/status';
import { addressTextClass } from './AddressLink';
import { CopyButton } from './CopyButton';
import { CopyNumber } from './CopyNumber';
import { SendMissedAlert } from './MosquitoCorrection';
import { MOSQUITO_RESULTS_ID, PurBlocked, PurDone, PurMarkButton, PurNotNeeded, usePur } from './PurStatus';

type Report = Awaited<ReturnType<typeof listMosquitoReports>>['records'][number];
type Marked = { records: Array<{ id: string; seen: number }>; undo?: string };

const reportsText = (count: number) => (count === 1 ? '1 report' : `${count} reports`);
const isDue = (report: Report) => report.pesticides.some(item => purTask(item) === 'add');

/** Marks the pesticide on several reports with one save, so one Undo takes it all back. */
function useMarkSelected(reports: readonly Report[], onMarked: () => void) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: ({ records, undo }: Marked) => markPur({ data: { records, undo } }),
    onSuccess: ({ at, saved, incomplete }, { records, undo }) => {
      if (undo) {
        const left = records.filter(record => !saved.includes(record.id));
        if (incomplete) toast.error('Some PUR marks weren’t undone.', { duration: 10_000, action: { label: 'Try again', onClick: () => save.mutate({ records: left, undo }) } });
        else toast.success('PUR marks undone.');
        return;
      }
      if (!incomplete) onMarked();
      if (!at) { toast.info('Someone already marked these in PUR.'); return; }
      // Undo takes back only what this save marked.
      const done = records.filter(record => saved.includes(record.id));
      const options = { duration: 10_000, action: { label: 'Undo', onClick: () => save.mutate({ records: done, undo: at }) } };
      if (incomplete) toast.error('Only some of these were marked in PUR. Mark the rest again.', options);
      else toast.success(`${reportsText(reports.filter(report => report.pesticides.some(item => saved.includes(item.id))).length)} marked as entered in PUR.`, options);
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'That didn’t save. Try again.'),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['mosquitoReports'] }),
        queryClient.invalidateQueries({ queryKey: ['pur', 'count'] }),
      ]);
      setTimeout(() => { if (document.activeElement === document.body) document.getElementById(MOSQUITO_RESULTS_ID)?.focus({ preventScroll: true }); }, 100);
    },
  });
  return save;
}

/** The PUR Log as a table, for copying many reports into the state's site at a desk. Phones get the cards. */
export function PurTable({ reports }: { reports: readonly Report[] }) {
  const [picked, setPicked] = useState<readonly string[]>([]);
  const save = useMarkSelected(reports, () => setPicked([]));
  const selectable = reports.filter(report => report.pesticides.some(canCopyForPur) || isDue(report));
  const selectionScope = selectable.map(report => report.id).join('|');
  useEffect(() => { setPicked([]); }, [selectionScope]);
  // Only what is on the page counts, so a filter or a mark never leaves something picked out of sight.
  const chosen = selectable.filter(report => picked.includes(report.id));
  const due = chosen.filter(isDue);
  const leftOut = chosen.flatMap(report => report.pesticides).filter(item => purTask(item) === 'blocked').length;
  const records = due.flatMap(report => report.pesticides.map(item => ({ id: item.id, seen: item.corrections.length })));
  const tooMany = records.length > PUR_MARK_MAX;
  const all = selectable.length > 0 && chosen.length === selectable.length;
  const toggle = (id: string) => setPicked(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]));
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div role="group" aria-label="Selected reports" className="flex flex-wrap items-center gap-sm border-b border-border px-md py-sm">
        <p role="status" className="mr-auto font-label text-label-md tabular-nums">{chosen.length} selected</p>
        <CopyButton variant="outline" className="min-h-tap" disabled={!chosen.some(report => report.pesticides.some(canCopyForPur))} done={`${reportsText(chosen.length)} copied. Paste into a spreadsheet.${leftOut ? ` Left out ${leftOut === 1 ? 'one product' : `${leftOut} products`} with no EPA number.` : ''}`} text={() => purRowsText(chosen)}>Copy selected for PUR</CopyButton>
        <Button type="button" className="min-h-tap font-label text-label-md" disabled={!due.length || tooMany || save.isPending} onClick={() => save.mutate({ records })}>{save.isPending ? 'Saving…' : 'Mark selected as entered'}</Button>
        {tooMany && <p role="alert" className="w-full text-right font-body text-body-sm text-destructive">Select fewer reports. You can mark up to {PUR_MARK_MAX} products at a time.</p>}
      </div>
      <table className="w-full table-fixed font-body text-body-sm tabular-nums">
        <caption className="sr-only">Mosquito reports and the pesticide applied</caption>
        <thead>
          <tr className={`${tableHeadClass} text-left`}>
            <th scope="col" className="w-12 pl-md"><Checkbox checked={all ? true : chosen.length ? 'indeterminate' : false} disabled={!selectable.length} onCheckedChange={() => setPicked(all ? [] : selectable.map(report => report.id))} aria-label="Select all reports on this page" /></th>
            <th scope="col" className="w-[17%] px-sm font-medium">Applied</th>
            <th scope="col" className="px-sm font-medium">Location</th>
            <th scope="col" className="w-[28%] px-sm font-medium">Pesticide</th>
            <th scope="col" className="w-[27%] px-sm font-medium">PUR</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {reports.map(report => <PurRow key={report.id} report={report} selectable={selectable.includes(report)} checked={chosen.includes(report)} onToggle={() => toggle(report.id)} />)}
        </tbody>
      </table>
    </div>
  );
}

function PurRow({ report, selectable, checked, onToggle }: { report: Report; selectable: boolean; checked: boolean; onToggle: () => void }) {
  const status = purStatus(report.pesticides);
  const pur = usePur(report.pesticides, report.location);
  const times = [...new Set(report.pesticides.filter(item => !item.mistake).map(item => sfDateTime(item.appliedAt) || 'Time not recorded'))];
  return (
    <tr className={`align-top ${checked ? 'bg-secondary/40' : 'hover:bg-primary/[0.04]'}`}>
      <td className="py-md pl-md"><Checkbox checked={checked} disabled={!selectable} onCheckedChange={onToggle} aria-label={`Select ${report.location}`} /></td>
      <td className="break-words px-sm py-md">
        {times.length ? times.map(time => <p key={time}>{time}</p>) : <p className="text-muted-foreground">{report.olderPesticide ? 'See the field report' : 'Nothing applied'}</p>}
        <p className="text-muted-foreground">{report.technicianName}</p>
      </td>
      <th scope="row" className="break-words px-sm py-md text-left font-normal">
        <span ref={pur.place} tabIndex={-1} className={`block outline-none ${addressTextClass('table')}`}>{report.location || 'No address'}</span>
        <span className="block text-muted-foreground">{[report.answers.exactSpot, report.crossStreet && `Near ${report.crossStreet}`, report.zipCode, report.answers.waterSource].filter(Boolean).join(' · ')}</span>
        <CopyButton className="-ml-4 min-h-tap" done="Site copied." aria-label={`Copy site: ${report.location}`} text={() => siteText(report)}>Copy site</CopyButton>
        {report.alertMissing && <SendMissedAlert id={report.id} location={report.location} canSend={report.canCorrect} className="sm:flex-col sm:items-stretch" />}
      </th>
      <td className="px-sm py-md">
        <ul className="space-y-sm">
          {report.pesticides.map(item => (
            <li key={item.id}>
              <p className={`break-words ${item.mistake ? 'text-muted-foreground line-through' : 'font-medium'}`}>{item.product}, {amountText(item.amount, item.unit)}</p>
              {item.mistake ? <Badge tone="strong">Entered by mistake</Badge> : (
                <div className="text-muted-foreground">
                  {item.registration ? <span className="flex items-center">EPA Reg. No. {item.registration}<CopyNumber value={item.registration} name="registration number" /></span> : <span className="block font-medium text-destructive">No EPA registration number</span>}
                  {isPartlyInPur(report.pesticides) && <span className="block">{isInPur(item) ? 'Already in PUR' : 'Still to add to PUR'}</span>}
                  <CopyButton className="-ml-4 min-h-tap" disabled={!canCopyForPur(item)} done="Row copied." aria-label={`Copy row: ${item.product} at ${report.location}`} text={() => pasteRows([purCells(report, item)])}>Copy row</CopyButton>
                </div>
              )}
            </li>
          ))}
          {!report.pesticides.length && <li className={report.olderPesticide ? 'break-words font-medium' : 'text-muted-foreground'}>{report.olderPesticide || 'No pesticide recorded'}</li>}
        </ul>
      </td>
      <td className="space-y-sm px-sm py-md">
        {/* An entered report says so in the line below, with who and when. */}
        {status && status !== 'added' && <Badge tone={PUR_BADGES[status].tone} icon={PUR_BADGES[status].icon}>{PUR_BADGES[status].label}</Badge>}
        <PurBlocked pur={pur} />
        <PurNotNeeded pur={pur} olderPesticide={report.olderPesticide} />
        <PurDone pur={pur} />
        <PurMarkButton pur={pur} quiet className="w-full [&>button:first-child]:min-w-0 [&>button:first-child]:whitespace-normal [&>button:first-child]:px-sm" />
      </td>
    </tr>
  );
}
