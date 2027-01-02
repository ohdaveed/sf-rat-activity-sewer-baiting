import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Banner } from '@project/components/ui/banner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Textarea } from '@project/components/ui/textarea';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@project/components/ui/collapsible';
import { AlertTriangle, Bug, ChevronDown, CircleSlash, FileText, Flag, FlaskConical, Link2Off, MapPin, Truck } from 'lucide-react';
import { closeBaitingRequest, revokePestecLink } from '../lib/pestec-staff.functions';
import { formatDay } from '../lib/dates';
import { isRequestOpen, treatmentPointLabel } from '../lib/locations';
import { idText } from '../lib/structure-ids';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS, pestecLateWord, pestecTiming, sfDayOf } from '../lib/pestec-timing';
import { isDemoOnly } from './complaint-attention';
import { PastBaitingSection } from './ManholeHistory';
import { ReviewNote, VisitReviewActions } from './VisitReview';
import { RichTooltip } from './RichTooltip';
import { rowHasMosquitoes } from '../lib/visit-review';
import { requestPestecLabel, resendReason } from '../lib/baiting-logic';
import { NEEDS_FOLLOW_UP_BADGE, pestecTone, someBaited } from '../lib/status';
import type { PestecLocationView, PestecVisitView, RequestView } from '../lib/reports.types';

// The colors live in lib/status.ts. Exported from here as well, for the screens that already import it from this file.

const mosquito = rowHasMosquitoes;

/** How late a request is and whether anything is baited. The card here and the top of the request page both read this. */
export const pestecStanding = (request: RequestView) => ({ ...pestecTiming(request), baited: someBaited(request.pestecVisits) });

/** Pestec's treatment reports for one baiting request, newest visit first, plus the link controls. */
export function PestecResponses({
  request,
  complaintId,
  isSupervisor = false,
  onRequestPage = false,
  sends = 1,
  onChanged,
}: {
  request: RequestView;
  complaintId: string;
  /** Supervisors close requests Pestec hasn't finished and clear follow-up flags. The server checks again. */
  isSupervisor?: boolean;
  /** The request page has its own heading, and says the status, what is late and why to resend at its top, so this leaves them out. */
  onRequestPage?: boolean;
  /** How many times it was sent. More than once shows with the date. */
  sends?: number;
  onChanged?: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const refresh = () =>
    onChanged ? onChanged() : queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', complaintId] });
  const revoke = useMutation({
    mutationFn: () => revokePestecLink({ data: { requestId: request.id } }),
    onSuccess: async () => { await refresh(); toast.success('Link revoked. Send to Pestec again to give them a new one.'); },
    onError: error => toast.error(error.message),
  });
  const sent = request.status === 'Sent to Pestec' || Boolean(request.sentToPestecAt);
  const closable = isSupervisor && isRequestOpen(request);
  // A test-only send went to a Mailtrap test inbox, never to Pestec: no tiles, no due clock.
  const demoOnly = isDemoOnly(request);
  if (!sent && !demoOnly && !request.pestecVisits.length) return null;
  const timing = pestecStanding(request);
  const late = pestecLateWord(timing);
  const resend = onRequestPage ? null : resendReason(request);
  // Each visit folds to one line. Only the newest one nobody has reviewed starts open.
  const openVisitId = newestUnreviewed(request.pestecVisits)?.id;

  return (
    <div className={onRequestPage ? undefined : 'mt-5 border-t pt-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!onRequestPage && <h3 className="flex items-center gap-2 font-label text-label-lg font-semibold"><Truck className="h-4 w-4 text-primary" />Pestec response</h3>}
        <div className="flex flex-wrap items-center gap-2">
          {!onRequestPage && (late || request.pestecStatus) && <Badge tone={pestecTone(late ?? request.pestecStatus)}>{requestPestecLabel({ ...timing, pestecStatus: request.pestecStatus })}</Badge>}
          {closable && <CloseRequestButton request={request} onClosed={refresh} />}
          {sent && (
            <div className="flex items-center gap-1">
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="ghost" size="sm" className="h-11 text-muted-foreground"><Link2Off className="mr-1.5 h-4 w-4" />Revoke link</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Revoke Pestec’s link for {request.requestNumber || 'this request'}?</AlertDialogTitle>
                    <AlertDialogDescription>The Confirm receipt and Report treatment results buttons in emails already sent stop working at once. Reports already received stay. Send to Pestec again to give them a new link.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Keep link</AlertDialogCancel><AlertDialogAction onClick={() => revoke.mutate()}>Revoke link</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <RichTooltip
                title="What revoking does"
                description="Stops the Confirm receipt and Report results buttons immediately. Earlier reports stay saved; resend to issue a new link."
                label="About revoking link"
              />
            </div>
          )}
        </div>
      </div>
      {request.pestecStatus === 'Closed' && request.closeReason && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-muted/60 px-3 py-2.5 text-sm"><span className="font-medium">Closed by a supervisor: </span>{request.closeReason}</p>}
      {request.pestecStatus === 'Treated' && request.closeReason && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-muted/60 px-3 py-2.5 text-sm"><span className="font-medium">No more treatment needed: </span>{request.closeReason}</p>}
      {demoOnly && <Banner icon={FlaskConical} announce="off" className="mt-3 p-md">Sent to the test address on {formatDay(sfDayOf(request.demoSentAt))}. Not sent to Pestec.</Banner>}
      {sent && request.pestecLinkExpiresAt && <p className="mt-1 text-xs text-muted-foreground">Pestec’s link works until {formatDay(sfDayOf(request.pestecLinkExpiresAt))}.</p>}
      {resend === 'no_link' && <p className="mt-1 text-xs text-accent-foreground">Pestec doesn’t have a working link. A supervisor needs to send this again.</p>}
      {resend === 'not_saved' && <p className="mt-1 text-xs text-accent-foreground">Pestec may already have this. The app couldn’t save whether the email went out. A supervisor needs to send this again.</p>}
      {resend === 'edited' && <p className="mt-1 text-xs text-accent-foreground">Edited since last sent. Pestec still has the earlier version. A supervisor needs to send this again.</p>}
      {sent && timing.sentDay && (
        <div className="[container-type:inline-size]"><div className="mt-3 flex items-start gap-2"><dl className="grid flex-1 grid-cols-2 gap-2 [@container_(min-width:26rem)]:grid-cols-4">
          <DateTile label={sends > 1 ? 'Last sent' : 'Sent'} day={timing.sentDay} note={sends > 1 ? `(${sends} sends)` : ''} />
          <DateTile label="Opened" day={timing.openedDay} />
          <DateTile label="Confirmed" day={timing.acknowledgedDay} late={timing.acknowledgementLate && 'Not confirmed'} tone="caution" />
          <DateTile label="Reported" day={timing.baitedDay} late={timing.overdue && `Overdue, was due ${formatDay(timing.dueBy)}`} pending={timing.dueBy ? `Due ${formatDay(timing.dueBy)}` : ''} />
        </dl><RichTooltip title="Pestec timing clocks" description={`Pestec has ${PESTEC_ACK_BUSINESS_DAYS} business days to confirm receipt and ${PESTEC_RESPONSE_TARGET_DAYS} calendar days to report, counted from a real send. Test-address sends don’t start either clock.`} label="About Pestec timing clocks" /></div></div>
      )}
      {!onRequestPage && sent && (timing.acknowledgementLate || timing.overdue) && (
        <ul className="mt-2 space-y-1">
          {timing.acknowledgementLate && <li className="flex items-start gap-1.5 text-xs font-medium text-accent-foreground"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Not confirmed: Pestec didn’t confirm receipt within {PESTEC_ACK_BUSINESS_DAYS} business days.</li>}
          {timing.overdue && <li className="flex items-start gap-1.5 text-xs font-medium text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Overdue: no treatment report after {PESTEC_RESPONSE_TARGET_DAYS} days.</li>}
        </ul>
      )}
      {request.pestecVisits.length === 0
        ? !demoOnly && <p className="mt-3 rounded-lg bg-muted/50 px-3 py-3 text-sm text-muted-foreground">No treatment report from Pestec yet.</p>
        : <div className="mt-3 space-y-3">{request.pestecVisits.map(visit => <VisitCard key={visit.id} visit={visit} isSupervisor={isSupervisor} defaultOpen={visit.id === openVisitId} />)}</div>}
    </div>
  );
}

function CloseRequestButton({ request, onClosed }: { request: RequestView; onClosed: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const close = useMutation({
    mutationFn: () => closeBaitingRequest({ data: { requestId: request.id, reason: reason.trim() } }),
    onSuccess: async () => { await onClosed(); setOpen(false); setReason(''); toast.success(`${request.requestNumber || 'Request'} closed.`); },
    onError: error => toast.error(error.message),
  });
  const reasonId = `close-reason-${request.id}`;
  return (
    <AlertDialog open={open} onOpenChange={next => { if (!close.isPending) setOpen(next); }}>
      <AlertDialogTrigger asChild><Button variant="outline" size="sm" className="h-11"><CircleSlash className="mr-1.5 h-4 w-4" />Close request</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Close {request.requestNumber || 'this request'}?</AlertDialogTitle>
          <AlertDialogDescription>It stops counting as unfinished. Reports Pestec sends later are still saved, but the request stays closed. Pestec’s page will say it is closed, but not why, and they get no email.</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1.5">
          <label htmlFor={reasonId} className="text-sm font-semibold">Why are you closing it?</label>
          <Textarea id={reasonId} value={reason} maxLength={1000} required onChange={event => setReason(event.target.value)} placeholder="For example: tree well paved over, nothing left to treat." />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={close.isPending}>Keep it open</AlertDialogCancel>
          <Button className="h-11" disabled={!reason.trim() || close.isPending} onClick={() => close.mutate()}>{close.isPending ? 'Closing…' : 'Close request'}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A late tile has the color of its pill: yellow for Not confirmed, red for Overdue. */
const LATE_TILE = {
  caution: { box: 'border-warning-foreground/40 bg-warning/20', value: 'text-accent-foreground' },
  danger: { box: 'border-destructive/40 bg-destructive/5', value: 'text-destructive' },
};

function DateTile({ label, day, late = false, tone = 'danger', pending = '', note = '' }: { label: string; day: string; late?: string | false; tone?: keyof typeof LATE_TILE; pending?: string; note?: string }) {
  const look = late ? LATE_TILE[tone] : { box: 'bg-background', value: 'text-muted-foreground' };
  return (
    <div className={`min-w-0 rounded-lg border px-3 py-2 ${look.box}`}>
      <dt className="font-label text-label-sm font-medium text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 break-words text-sm font-medium ${day ? '' : look.value}`}>{day ? [formatDay(day), note].filter(Boolean).join(' ') : late || pending || 'Not yet'}</dd>
    </div>
  );
}

function newestUnreviewed(visits: PestecVisitView[]) {
  return visits.filter(visit => visit.reviewStatus !== 'Reviewed').sort((a, b) => b.dateResponded.localeCompare(a.dateResponded))[0];
}

function VisitCard({ visit, isSupervisor, defaultOpen = false }: { visit: PestecVisitView; isSupervisor: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const baited = visit.locations.filter(row => row.treated === 'Baited').length;
  const hasMosquito = visit.locations.some(mosquito);
  const reviewed = visit.reviewStatus === 'Reviewed';
  const flagged = visit.reviewStatus === 'Needs follow-up';
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <article className="rounded-xl border bg-background">
        <CollapsibleTrigger className="flex min-h-14 w-full flex-wrap items-start justify-between gap-2 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4">
          <span className="min-w-0 flex-[1_1_14rem]">
            <span className="block text-sm font-semibold">{visit.visitType} · {formatDay(visit.dateResponded)}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{visit.pestecTechnician || 'Pestec'} · {visit.locations.length} location{visit.locations.length === 1 ? '' : 's'}, {baited} baited</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {hasMosquito && <Badge tone="caution"><Bug className="h-3 w-3" aria-hidden="true" />Mosquitoes</Badge>}
            <Badge tone={reviewed ? 'quiet' : flagged ? NEEDS_FOLLOW_UP_BADGE.tone : 'plain'}>{flagged && <Flag className="h-3 w-3" aria-hidden="true" />}{reviewed ? 'Reviewed' : flagged ? 'Needs follow-up' : 'Unreviewed'}</Badge>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </span>
        </CollapsibleTrigger>
        {visit.reviewNote && <div className="px-3 pb-3 sm:px-4"><ReviewNote status={visit.reviewStatus} note={visit.reviewNote} /></div>}
        <CollapsibleContent className="px-3 pb-3 sm:px-4 sm:pb-4">
          {visit.invoiceBaitTotal !== null && visit.invoiceBaitTotal !== undefined && <p className="mb-3 text-sm text-muted-foreground">Printed invoice total: {visit.invoiceBaitTotal} each · Location rows total: {visit.locations.reduce((sum, row) => sum + (row.baitPlaced ?? 0), 0)} each applied</p>}
          <ul className="divide-y rounded-lg border">
            {visit.locations.map(row => <LocationRow key={row.id} row={row} />)}
          </ul>
          {visit.overallNotes && <div className="mt-3 text-sm"><p className="font-label text-label-sm font-medium text-muted-foreground">Notes</p><p className="whitespace-pre-wrap">{visit.overallNotes}</p></div>}
          {visit.photos.length > 0 && <Photos photos={visit.photos} />}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <VisitReviewActions visitId={visit.id} status={visit.reviewStatus} note={visit.reviewNote} isSupervisor={isSupervisor} subject={`${visit.visitType || 'Visit'}, ${formatDay(visit.dateResponded)}`} className="w-full sm:w-auto" />
          </div>
        </CollapsibleContent>
      </article>
    </Collapsible>
  );
}

function LocationRow({ row }: { row: PestecLocationView }) {
  const unit = row.baitUnit ? ` ${row.baitUnit}` : '';
  const bait = row.treated === 'Baited'
    ? [row.baitProduct, row.baitPlaced !== null ? `${row.baitPlaced}${unit} placed` : '', row.undilutedOz !== null ? `${row.undilutedOz} oz undiluted` : '', row.baitConsumed !== null ? `${row.baitConsumed}${unit} eaten` : '', row.baitEaten].filter(Boolean).join(' · ')
    : 'Not baited';
  const mapUrl = row.latitude !== null && row.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${row.latitude},${row.longitude}` : '';
  const facts: Array<[string, string]> = ([
    ['Bait', bait],
    ['Reason not baited', row.reasonNotBaited ?? ''],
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
        <p className="min-w-0 break-words text-sm font-medium">{treatmentPointLabel(row.structureType)}: {row.location}{idText(row) && <span className="text-muted-foreground"> · {idText(row)}</span>}</p>
        {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" aria-label={`Map: ${row.location || treatmentPointLabel(row.structureType)}`} className="-my-2 -mr-2 inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium text-primary hover:bg-muted"><MapPin className="h-3.5 w-3.5" />Map</a>}
      </div>
      <dl className="mt-2 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="font-label text-label-sm font-medium text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
      </dl>
      {row.photos.length > 0 && <Photos photos={row.photos} />}
      <PastBaitingSection nodeId={row.structureId} />
    </li>
  );
}

function Photos({ photos }: { photos: Array<{ url: string; filename: string }> }) {
  return <div className="mt-2 flex flex-wrap gap-2">{photos.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs text-primary hover:bg-muted sm:min-h-0"><FileText className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{file.filename || `Photo ${index + 1}`}</span></a>)}</div>;
}
