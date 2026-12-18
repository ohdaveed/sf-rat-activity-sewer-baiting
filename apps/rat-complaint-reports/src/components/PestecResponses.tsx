import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { AlertTriangle, Bug, Check, FileText, Link2Off, MapPin, Truck } from 'lucide-react';
import { markPestecVisitReviewed, revokePestecLink } from '../lib/pestec-staff.functions';
import { formatDay } from '../lib/dates';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS, pestecTiming } from '../lib/pestec-timing';
import type { PestecLocationView, PestecVisitView, RequestView } from '../lib/reports.types';

const pill = 'shadow-none border-transparent';
const PESTEC_STATUS_CLASS: Record<string, string> = {
  'Awaiting Pestec': `${pill} bg-accent text-accent-foreground`,
  Responded: `${pill} bg-primary/10 text-primary`,
  Treated: `${pill} bg-secondary text-secondary-foreground`,
  'Could not treat': `${pill} bg-destructive/10 text-destructive`,
  Closed: `${pill} bg-muted text-muted-foreground`,
};
export const pestecStatusClass = (status: string) => PESTEC_STATUS_CLASS[status] ?? `${pill} bg-muted text-muted-foreground`;

const mosquito = (row: PestecLocationView) => Boolean(row.mosquitoesSeen && row.mosquitoesSeen !== 'None');

/** Pestec's treatment reports for one baiting request, newest visit first, plus the link controls. */
export function PestecResponses({ request, complaintId }: { request: RequestView; complaintId: string }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', complaintId] });
  const revoke = useMutation({
    mutationFn: () => revokePestecLink({ data: { requestId: request.id } }),
    onSuccess: async () => { await refresh(); toast.success('Link revoked. Send to Pestec again to give them a new one.'); },
    onError: error => toast.error(error.message),
  });
  const sent = request.status === 'Sent to Pestec' || Boolean(request.sentToPestecAt);
  if (!sent && !request.pestecVisits.length) return null;
  const timing = pestecTiming(request);

  return (
    <div className="mt-5 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4 text-primary" />Pestec response</h3>
        <div className="flex flex-wrap items-center gap-2">
          {request.pestecStatus && <Badge className={pestecStatusClass(request.pestecStatus)}>{request.pestecStatus}</Badge>}
          {sent && (
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="ghost" size="sm" className="h-9 text-muted-foreground"><Link2Off className="mr-1.5 h-4 w-4" />Revoke link</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Revoke Pestec’s link for {request.requestNumber || 'this request'}?</AlertDialogTitle>
                  <AlertDialogDescription>The Confirm receipt and Report treatment results buttons in emails already sent stop working at once. Reports already received stay. Send to Pestec again to give them a new link.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Keep link</AlertDialogCancel><AlertDialogAction onClick={() => revoke.mutate()}>Revoke link</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
      {request.pestecLinkExpiresAt && !request.needsResend && <p className="mt-1 text-xs text-muted-foreground">Pestec’s link works until {formatDay(request.pestecLinkExpiresAt.slice(0, 10))}.</p>}
      {request.needsResend && <p className="mt-1 text-xs text-accent-foreground">Pestec doesn’t have a working link. Send to Pestec again.</p>}
      {timing.sentDay && (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <DateTile label="Sent" day={timing.sentDay} />
          <DateTile label="Opened" day={timing.openedDay} />
          <DateTile label="Acknowledged" day={timing.acknowledgedDay} late={timing.acknowledgementLate} />
          <DateTile label="Baited" day={timing.baitedDay} late={timing.overdue} pending={timing.dueBy ? `Due ${formatDay(timing.dueBy)}` : ''} />
        </dl>
      )}
      {(timing.acknowledgementLate || timing.overdue) && (
        <ul className="mt-2 space-y-1">
          {timing.acknowledgementLate && <li className="flex items-start gap-1.5 text-xs font-medium text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Not acknowledged after {PESTEC_ACK_BUSINESS_DAYS} business days.</li>}
          {timing.overdue && <li className="flex items-start gap-1.5 text-xs font-medium text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />No treatment report after {PESTEC_RESPONSE_TARGET_DAYS} days (due {formatDay(timing.dueBy)}).</li>}
        </ul>
      )}
      {request.pestecVisits.length === 0
        ? <p className="mt-3 rounded-lg bg-muted/50 px-3 py-3 text-sm text-muted-foreground">No treatment report from Pestec yet.</p>
        : <div className="mt-3 space-y-3">{request.pestecVisits.map(visit => <VisitCard key={visit.id} visit={visit} onChanged={refresh} />)}</div>}
    </div>
  );
}

function DateTile({ label, day, late = false, pending = '' }: { label: string; day: string; late?: boolean; pending?: string }) {
  return (
    <div className={`min-w-0 rounded-lg border px-3 py-2 ${late ? 'border-destructive/40 bg-destructive/5' : 'bg-background'}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 truncate text-sm font-medium ${day ? '' : late ? 'text-destructive' : 'text-muted-foreground'}`}>{day ? formatDay(day) : late ? 'Overdue' : pending || 'Not yet'}</dd>
    </div>
  );
}

function VisitCard({ visit, onChanged }: { visit: PestecVisitView; onChanged: () => Promise<unknown> }) {
  const review = useMutation({
    mutationFn: (status: 'Reviewed' | 'New') => markPestecVisitReviewed({ data: { visitId: visit.id, status } }),
    onSuccess: async () => { await onChanged(); },
    onError: error => toast.error(error.message),
  });
  const baited = visit.locations.filter(row => row.treated === 'Baited').length;
  const hasMosquito = visit.locations.some(mosquito);
  const reviewed = visit.reviewStatus === 'Reviewed';
  return (
    <article className="rounded-xl border bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{visit.visitType} · {formatDay(visit.dateResponded)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{visit.pestecTechnician || 'Pestec'} · {visit.locations.length} location{visit.locations.length === 1 ? '' : 's'}, {baited} baited</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasMosquito && <Badge className={`${pill} bg-destructive/10 text-destructive`}><Bug className="mr-1 h-3 w-3" />Mosquitoes</Badge>}
          <Badge className={reviewed ? `${pill} bg-muted text-muted-foreground` : `${pill} bg-accent text-accent-foreground`}>{reviewed ? 'Reviewed' : 'Unreviewed'}</Badge>
        </div>
      </div>
      <ul className="mt-3 divide-y rounded-lg border">
        {visit.locations.map(row => <LocationRow key={row.id} row={row} />)}
      </ul>
      {visit.overallNotes && <p className="mt-3 whitespace-pre-wrap text-sm"><span className="text-xs font-medium text-muted-foreground">Notes: </span>{visit.overallNotes}</p>}
      {visit.photos.length > 0 && <Photos photos={visit.photos} />}
      <div className="mt-3 flex justify-end">
        <Button variant={reviewed ? 'ghost' : 'outline'} size="sm" className="h-9" disabled={review.isPending} onClick={() => review.mutate(reviewed ? 'New' : 'Reviewed')}>
          <Check className="mr-1.5 h-4 w-4" />{reviewed ? 'Mark unreviewed' : 'Mark reviewed'}
        </Button>
      </div>
    </article>
  );
}

function LocationRow({ row }: { row: PestecLocationView }) {
  const unit = row.baitUnit ? ` ${row.baitUnit}` : '';
  const bait = row.treated === 'Baited'
    ? [row.baitProduct, row.baitPlaced !== null ? `${row.baitPlaced}${unit} placed` : '', row.baitConsumed !== null ? `${row.baitConsumed}${unit} eaten` : '', row.baitEaten].filter(Boolean).join(' · ')
    : 'Not baited';
  const mapUrl = row.latitude !== null && row.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${row.latitude},${row.longitude}` : '';
  const facts: Array<[string, string]> = ([
    ['Bait', bait],
    ['Activity', row.evidence.join(', ')],
    ['Obstructed', row.obstructed ? [row.obstructionTypes.join(', '), row.obstructionNotes].filter(Boolean).join(' — ') : ''],
    ['Missing', row.missingHardware.filter(item => item !== 'None').join(', ') + (row.hardwareReplaced ? ' (replaced)' : '')],
    ['Standing water', row.standingWater],
    ['Mosquitoes', mosquito(row) ? `${row.mosquitoesSeen}, ${row.mosquitoLevel}` : ''],
    ['Notes', row.notes],
  ] as Array<[string, string]>).filter(([, value]) => value.trim().length > 0);
  return (
    <li className="p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-medium">{row.structureType}: {row.location}{row.structureId && <span className="text-muted-foreground"> · {row.structureId}</span>}</p>
        {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary"><MapPin className="h-3.5 w-3.5" />Map</a>}
      </div>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {facts.map(([label, value]) => <div key={label} className="contents"><dt className="text-xs font-medium text-muted-foreground sm:pt-0.5">{label}</dt><dd className="mb-1 break-words sm:mb-0">{value}</dd></div>)}
      </dl>
      {row.photos.length > 0 && <Photos photos={row.photos} />}
    </li>
  );
}

function Photos({ photos }: { photos: Array<{ url: string; filename: string }> }) {
  return <div className="mt-2 flex flex-wrap gap-2">{photos.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs text-primary"><FileText className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{file.filename || `Photo ${index + 1}`}</span></a>)}</div>;
}
