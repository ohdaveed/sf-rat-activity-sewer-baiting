import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bug,
  Droplets,
  ExternalLink,
  MapPin,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Send,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@project/components/ui/dropdown-menu';
import { Skeleton } from '@project/components/ui/skeleton';
import { isDeletableRequest, pestecMayHave, requestStatusLine, resendReason, SENT_NOT_SAVED } from '../lib/baiting-logic';
import { PinMap } from './PinMap';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import { deleteBaitingRequest } from '../lib/baiting.functions';
import { treatmentPointLabel } from '../lib/locations';
import { signLabels } from '../lib/sign-levels';
import { openPestecReportForm, sendInspectionToPestec } from '../lib/reports.functions';
import { formatDay } from '../lib/dates';
import { sfDayOf } from '../lib/pestec-timing';
import { REQUEST_LINE_BADGES } from '../lib/status';
import type { BaitingRequestDetail } from '../lib/baiting.types';
import type { RequestView } from '../lib/reports.types';
import { ActivityTable } from './ActivityTable';
import { BaitingRequestForm } from './BaitingRequestForm';
import { BackLink, REQUESTS } from './BackLink';
import { PestecResponses, pestecStanding } from './PestecResponses';
import { useDemoMode } from './queue-pestec';
import { RequestAgain } from './RequestAgain';
import { RequestSupport } from './RequestSupport';
import { LevelText } from './LevelText';

const isImageAttachment = (filename: string, mimeType?: string) =>
  Boolean(mimeType?.startsWith('image/')) || /\.(png|jpe?g|gif|webp|heic)$/i.test(filename);

function toPestecRequestView(detail: BaitingRequestDetail): RequestView {
  return {
    id: detail.id,
    locationOfSewer: detail.locationOfSewer,
    dateActivityObserved: detail.dateActivityObserved,
    observedRodentActivity: detail.observedRodentActivity,
    signLevels: detail.signLevels,
    pestsObserved: detail.pestsObserved,
    otherActivity: detail.otherActivity,
    treeWellsWithActivity: detail.treeWellsWithActivity,
    catchBasinsWithActivity: detail.catchBasinsWithActivity,
    activityLevel: detail.activityLevel,
    foodAndGarbageSources: detail.foodAndGarbageSources,
    harborageSitesObserved: detail.harborageSitesObserved,
    additionalInformation: detail.additionalInformation,
    photosOrMaps: detail.photosOrMaps,
    zipCode: detail.zipCode,
    latitude: detail.latitude,
    longitude: detail.longitude,
    status: detail.status,
    sentToPestecAt: detail.sentToPestecAt,
    demoSentAt: detail.demoSentAt,
    needsResend: detail.needsResend,
    createdAt: detail.createdAt,
    requestNumber: detail.requestNumber,
    pestecStatus: detail.pestecStatus,
    pestecLinkVersion: detail.pestecLinkVersion,
    pestecLinkExpiresAt: detail.pestecLinkExpiresAt,
    firstPestecResponseAt: detail.firstPestecResponseAt,
    lastPestecVisitAt: detail.lastPestecVisitAt,
    emailFirstOpenedAt: detail.emailFirstOpenedAt,
    acknowledgedAt: detail.acknowledgedAt,
    closeReason: detail.closeReason,
    pestecVisits: detail.pestecVisits,
  };
}

function DeleteRequestMenu({ requestNumber, testReports, pending, onDelete }: { requestNumber: string; testReports: number; pending: boolean; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <PlainTooltip label="More actions">
          <DropdownMenuTrigger asChild>
            <Button ref={trigger} type="button" variant="outline" size="icon" className="min-h-tap w-tap" aria-label="More actions" disabled={pending}>
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        </PlainTooltip>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem className="min-h-tap px-3 font-label text-label-md text-destructive focus:bg-destructive-soft focus:text-destructive" onSelect={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" />
            Delete request
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        {/* The menu item that opened this is gone by now, so focus goes back to the ⋯ button. */}
        <AlertDialogContent onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {requestNumber || 'this baiting request'}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the baiting request{testReports > 0 && `, with ${testReports === 1 ? 'the test report' : `the ${testReports} test reports`} sent on it`}. Linked complaints stay intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep request</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete}>Delete request</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function BaitingRequestDetailView({
  detail,
  onDeleted,
}: {
  detail: BaitingRequestDetail;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  // A pin with only mosquitoes has nothing Pestec would bait, so "Rodent activity" would be wrong above its details.
  const activityRows = detail.activity.map(row => (
    row.activity === 'Rodent activity' && row.pestDetails?.some(line => /^(Mosquitoes|Larvae)/.test(line))
      ? { ...row, activity: detail.sentToPestecAt ? 'Mosquitoes only' : 'Mosquitoes, not part of this request' }
      : row
  ));
  const queryClient = useQueryClient();
  const { demoMode } = useDemoMode();

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['baiting', 'detail', detail.id] }),
      queryClient.invalidateQueries({ queryKey: ['baiting', 'list'] }),
      // Review shows what is saved, sent and closed too, and would act on its old copy.
      queryClient.invalidateQueries({ queryKey: ['review'] }),
      detail.complaintRecordId
        ? queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', detail.complaintRecordId] })
        : Promise.resolve(),
    ]);
  };

  const sendMutation = useMutation({
    mutationFn: () => sendInspectionToPestec({ data: { requestId: detail.id } }),
    onSuccess: async result => {
      await refresh();
      if (result.sent) {
        toast.success(
          detail.needsResend && detail.status === 'Sent to Pestec'
            ? `Updated request ${detail.requestNumber} resent to Pestec, marked as updated.`
            : `Request ${detail.requestNumber} emailed to Pestec.`,
        );
      } else if (result.reason === 'test_inbox') {
        toast.info('Sent to the test address only. Nothing went to Pestec.');
      } else if (result.reason === 'no_recipient') {
        toast.warning('Add a Pestec recipient in Settings before sending.');
      } else if (result.reason === 'sent_not_saved') {
        toast.warning(SENT_NOT_SAVED);
      } else if (result.reason === 'already_sent') {
        toast.info('This request has already been sent to Pestec.');
      } else {
        toast.warning('The Pestec email did not go through. Try again in a moment.');
      }
    },
  });

  const openForm = useMutation({
    // The tab opens on the tap itself, because phones block one that opens after waiting for the server.
    mutationFn: async (tab: Window | null) => {
      try {
        const { url } = await openPestecReportForm({ data: { requestId: detail.id } });
        if (tab) tab.location.href = url; else window.location.assign(url);
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
    onSuccess: refresh,
    onError: error => toast.error(error instanceof Error ? error.message : 'Could not open the report form.'),
  });
  const startForm = () => {
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    openForm.mutate(tab);
  };

  const deleteMutation = useMutation({
    mutationFn: () => deleteBaitingRequest({ data: { id: detail.id } }),
    onSuccess: async () => {
      await Promise.all(['baiting', 'review'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
      toast.success('Baiting request deleted.');
      onDeleted();
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'Could not delete the request.'),
  });

  if (editing) {
    return (
      <BaitingRequestForm
        existing={detail}
        onCancel={() => setEditing(false)}
        onSaved={async () => {
          await refresh();
          setEditing(false);
        }}
      />
    );
  }

  const hasPin = detail.latitude !== null && detail.longitude !== null;
  const mapUrl = hasPin
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${detail.latitude},${detail.longitude}`)}`
    : '';
  // An edited request is resent from the banner at the top, so the delivery card doesn't repeat the button.
  // Stays on the page beside the button, because a pop-up is gone before it can be acted on.
  const sendProblem = sendMutation.isError && (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-surface p-3 font-body text-body-sm text-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">Not sent to Pestec</p>
        <p className="mt-0.5 break-words">{sendMutation.error instanceof Error ? sendMutation.error.message : 'Could not email Pestec.'}</p>
        {sendMutation.error instanceof Error && sendMutation.error.message.includes('treatment failure notice') && (
          <Link to="/review" hash="treatment-failures" className="inline-flex min-h-tap items-center font-label text-label-md font-medium text-link underline underline-offset-2">Go to Treatment failures</Link>
        )}
      </div>
    </div>
  );
  const canOpenForm = demoMode && detail.canSend && !pestecMayHave(detail) && detail.pestecStatus !== 'Closed';
  const showSendAction = detail.canSend && detail.status !== 'Sent to Pestec' && !detail.needsResend;
  // The same words the Requests list gives this request. Larvae keep their own badge here, in the list's tone,
  // so the top of the page never has more than two pills.
  const view = toPestecRequestView(detail);
  const line = requestStatusLine({
    ...view,
    ...pestecStanding(view),
    acknowledged: Boolean(view.acknowledgedAt),
    mosquitoLarvaeInCatchBasin: detail.mosquitoLarvaeInCatchBasin,
  });
  const badges = [...line.text, ...line.pills];
  const larvae = badges.find(badge => badge.label === REQUEST_LINE_BADGES.mosquito_larvae.label);
  const status = badges.filter(badge => badge !== larvae);
  const resend = resendReason(detail);
  const noLink = resend === 'no_link';
  const notSaved = resend === 'not_saved';

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink record={`/baiting-requests/${detail.id}`} fallback={REQUESTS} />
        {detail.canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" className="min-h-tap cursor-pointer font-label text-label-md" onClick={() => setEditing(true)}>
              <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Edit
            </Button>
            {/* Sent requests are closed from the Pestec response card, not deleted. */}
            {isDeletableRequest(detail) && (
              <DeleteRequestMenu requestNumber={detail.requestNumber} testReports={detail.pestecVisits.length} pending={deleteMutation.isPending} onDelete={() => deleteMutation.mutate()} />
            )}
          </div>
        )}
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {detail.requestNumber && (
            <span className="font-mono text-mono-sm font-semibold tabular-nums text-primary">{detail.requestNumber}</span>
          )}
          {status.map(badge => <Badge key={badge.label} tone={badge.tone}>{badge.label}</Badge>)}
          {detail.activityLevel && (
            <LevelText level={detail.activityLevel} />
          )}
          {detail.cockroachesInCatchBasin && (
            <Badge tone="plain">
              <Bug className="h-3.5 w-3.5" aria-hidden="true" />
              Cockroaches in catch basin
            </Badge>
          )}
          {detail.mosquitoLarvaeInCatchBasin && (
            <Badge tone={larvae?.tone ?? 'caution'}>
              <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
              Mosquito larvae in catch basin
            </Badge>
          )}
        </div>
        <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">
          {detail.locationOfSewer || 'Location not entered'}
        </h1>
        <p className="font-body text-body-sm tabular-nums text-muted-foreground">
          {[
            detail.crossStreet ? `Cross street: ${detail.crossStreet}` : '',
            detail.zipCode ? `ZIP ${detail.zipCode}` : '',
            detail.dateActivityObserved ? `Observed ${formatDay(detail.dateActivityObserved)}` : '',
            `Filed by ${detail.requestedByName}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </header>

      {detail.needsResend && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-lg border border-warning-foreground/25 bg-warning p-4 text-sm text-warning-foreground sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{notSaved ? 'Pestec may already have this' : noLink ? 'Pestec has no working link' : 'Edited since last sent'}</p>
              <p className="mt-0.5 text-xs">
                {notSaved ? 'The app couldn’t save whether the email went out.' : noLink ? 'The link was revoked.' : 'Pestec still has the earlier version.'} {!detail.canSend ? 'A supervisor can resend it.' : notSaved ? 'Resend to make sure. Pestec may get a second copy.' : noLink ? 'Resend to email a new link.' : 'Resend to email the new details, marked as updated.'}
              </p>
            </div>
          </div>
          {detail.canSend && (
            <Button
              type="button"
              className="min-h-tap shrink-0 cursor-pointer font-label text-label-md"
              disabled={sendMutation.isPending}
              onClick={() => sendMutation.mutate()}
            >
              <Send className="mr-2 h-4 w-4" aria-hidden="true" />
              {sendMutation.isPending ? 'Sending...' : noLink || notSaved ? 'Resend request' : 'Resend updated request'}
            </Button>
          )}
        </div>
      )}
      {!showSendAction && sendProblem}
      {detail.pestecVisits.filter(visit => visit.emailsMissing?.length).map(visit => (
        <div key={visit.id} role="status" className="flex items-start gap-2.5 rounded-lg border border-warning-foreground/25 bg-warning p-4 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Staff may not have been emailed</p>
            <p className="mt-0.5 text-xs">
              The app has no record that {visit.emailsMissing!.map(name => (name === 'report' ? 'the report email' : 'the mosquito alert')).join(' or ')} went out for Pestec’s {formatDay(visit.dateResponded)} visit. The report itself is saved below. Tell anyone who needs to know, then mark the report Reviewed to clear this message.
            </p>
          </div>
        </div>
      ))}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {detail.activity.length > 0 && (
            <section className="rounded-lg border border-border bg-surface p-5 panel-shadow">
              <h2 className="font-headline text-headline-sm tabular-nums">Activity on this request ({detail.activity.length})</h2>
              <div className="mt-3"><ActivityTable label="Activity on this request" rows={activityRows} /></div>
            </section>
          )}

          {detail.supporting.length > 0 && <RequestSupport detail={detail} />}

          <section className="space-y-4 rounded-lg border border-border bg-surface p-5 panel-shadow">
            <h2 className="font-headline text-headline-sm">Request details</h2>

            <dl className="grid gap-4 sm:grid-cols-2">
              {detail.sourceType && <InfoField label="What to treat" value={detail.sourceType === 'Area' ? `Area within ${detail.areaFeet} feet` : treatmentPointLabel(detail.sourceType)} />}
              {detail.exactSpot && <InfoField label="Where exactly" value={detail.exactSpot} />}
              <InfoField label="Location" value={detail.locationOfSewer || '-'} />
              <InfoField label="Cross street & ZIP" value={[detail.crossStreet, detail.zipCode].filter(Boolean).join(' · ') || '-'} />
              <InfoField label="Date observed" value={formatDay(detail.dateActivityObserved) || '-'} />
              <div>
                <dt className="font-label text-label-sm font-medium text-muted-foreground">Location ID</dt>
                <dd className="mt-0.5 font-body text-body-sm">
                  {detail.locationRecordId ? <Link to="/locations/$id" params={{ id: detail.locationRecordId }} className="inline-flex min-h-tap items-center font-mono text-mono-sm font-medium tabular-nums text-link underline underline-offset-2 sm:min-h-0">{detail.locationId}</Link> : 'Not linked'}
                  {detail.batchNumber && <span className="block font-label text-label-sm tabular-nums text-muted-foreground">Sent in {detail.batchNumber}</span>}
                </dd>
              </div>
              <div>
                <dt className="font-label text-label-sm font-medium text-muted-foreground">Linked complaint</dt>
                <dd className="mt-1 text-sm font-medium">
                  {detail.complaintRecordId ? (
                    <Link
                      to="/complaints/$id"
                      params={{ id: detail.complaintRecordId }}
                      className="inline-flex min-h-tap items-center font-mono text-mono-sm tabular-nums text-link underline underline-offset-2 sm:min-h-0"
                    >
                      {detail.complaintId || detail.complaintIdEntered}
                    </Link>
                  ) : (
                    <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">
                      {detail.complaintIdEntered ? `${detail.complaintIdEntered} (not linked yet)` : 'None'}
                    </span>
                  )}
                </dd>
              </div>
              <InfoField
                label="Tree wells with activity"
                value={detail.treeWellsWithActivity !== null ? String(detail.treeWellsWithActivity) : '-'}
              />
              <InfoField
                label="Catch basins with activity"
                value={detail.catchBasinsWithActivity !== null ? String(detail.catchBasinsWithActivity) : '-'}
              />
            </dl>

            <div className="space-y-3 border-t border-border pt-4">
              <div>
                <p className="font-label text-label-sm font-medium text-muted-foreground">Observed rodent activity</p>
                {detail.observedRodentActivity.length ? (
                  <p className="mt-1 font-body text-body-sm text-foreground">{signLabels(detail.observedRodentActivity, detail.signLevels).join(', ')}</p>
                ) : (
                  <p className="mt-1 font-body text-body-sm text-muted-foreground">None recorded</p>
                )}
              </div>

              {detail.pestsObserved.length > 0 && (
                <div>
                  <p className="font-label text-label-sm font-medium text-muted-foreground">Pests observed</p>
                  <p className="mt-1 font-body text-body-sm text-foreground">{detail.pestsObserved.join(', ')}</p>
                </div>
              )}

              {detail.otherActivityNote && <LongField label="Other activity details" value={detail.otherActivityNote} />}
              <LongField label="Food and garbage sources" value={detail.foodAndGarbageSources} />
              <LongField label="Harborage sites observed" value={detail.harborageSitesObserved} />
              <LongField label="Additional information" value={detail.additionalInformation} />
            </div>
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-surface p-5 panel-shadow">
            <h2 className="font-headline text-headline-sm tabular-nums">Photos and maps ({detail.photosOrMaps.length})</h2>
            {detail.photosOrMaps.length === 0 ? (
              <p className="font-body text-body-sm text-muted-foreground">No photos or maps attached to this request.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {detail.photosOrMaps.map((file, index) =>
                  isImageAttachment(file.filename, file.mimeType) ? (
                    <a
                      key={`${file.url}-${index}`}
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group block overflow-hidden rounded-md border bg-muted/30 transition hover:border-primary"
                    >
                      <img
                        src={file.url}
                        alt={file.filename}
                        width={320}
                        height={240}
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <span className="block truncate px-2.5 py-2 text-xs text-link underline underline-offset-2">
                        {file.filename}
                      </span>
                    </a>
                  ) : (
                    <a
                      key={`${file.url}-${index}`}
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-14 items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm text-link underline underline-offset-2 hover:border-primary"
                    >
                      <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{file.filename}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ),
                )}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="space-y-3 rounded-lg border border-border bg-surface p-5 panel-shadow">
            <h2 className="font-headline text-headline-sm">Pestec delivery</h2>
            <p className="font-label text-label-sm tabular-nums text-muted-foreground">
              {detail.sentToPestecAt
                ? `Last sent ${formatDay(sfDayOf(detail.sentToPestecAt))}${detail.resendCount > 1 ? ` (${detail.resendCount} sends)` : ''}.`
                : 'Not sent to Pestec yet.'}
            </p>
            {showSendAction && (
              <Button
                type="button"
                className="min-h-tap w-full cursor-pointer font-label text-label-md"
                disabled={sendMutation.isPending}
                onClick={() => sendMutation.mutate()}
              >
                <Send className="mr-2 h-4 w-4" aria-hidden="true" />
                {sendMutation.isPending ? 'Sending...' : 'Send to Pestec'}
              </Button>
            )}
            {showSendAction && sendProblem}
            {canOpenForm && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <Button type="button" variant="outline" className="min-h-tap flex-1 cursor-pointer font-label text-label-md" disabled={openForm.isPending} onClick={startForm}>
                    <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                    {openForm.isPending ? 'Opening...' : 'Open Pestec’s report form'}
                  </Button>
                  <RichTooltip
                    title="Test-only form"
                    description="Opens the exact form Pestec receives without emailing them. Shown only in test mode and hidden when live sends are enabled."
                    label="About test-only form"
                  />
                </div>
                <p className="font-label text-label-sm text-muted-foreground">For testing. Opens the form Pestec gets, without the email. This button goes away when emails go to Pestec for real.</p>
              </div>
            )}
            <PestecResponses
              request={view}
              complaintId={detail.complaintRecordId}
              isSupervisor={detail.canSend}
              problemsOnTop
              onChanged={refresh}
            />
            <RequestAgain detail={detail} />
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-surface p-5 panel-shadow">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-headline-sm">Map pin</h2>
              {mapUrl && (
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-tap items-center gap-1 font-label text-label-sm font-medium text-link underline underline-offset-2 sm:min-h-0"
                >
                  Google Maps
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
            {hasPin ? (
              <>
                <PinMap latitude={detail.latitude as number} longitude={detail.longitude as number} />
                <p className="font-mono text-mono-sm tabular-nums text-muted-foreground">
                  {(detail.latitude as number).toFixed(6)}, {(detail.longitude as number).toFixed(6)}
                </p>
              </>
            ) : (
              <p className="flex items-center gap-2 font-label text-label-sm text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                No GPS pin saved for this request.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export function BaitingRequestDetailLoading() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <Skeleton className="h-10 w-44" />
      <Skeleton className="h-20 w-full" />
      <div className="grid gap-5 lg:grid-cols-3">
        <Skeleton className="h-96 rounded-lg lg:col-span-2" />
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  );
}

function InfoField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-label text-label-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words font-body text-body-sm font-medium tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function LongField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-label text-label-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 whitespace-pre-wrap font-body text-body-sm text-foreground">{value || 'None recorded'}</p>
    </div>
  );
}
