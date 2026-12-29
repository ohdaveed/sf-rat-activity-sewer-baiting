import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@project/components/ui/dropdown-menu';
import { DatePicker } from '@project/components/ui/date-picker';
import { directionsFromHere } from '../lib/directions-from-here';
import { complaintDirectionsUrl } from '../lib/map-pins';
import { archiveComplaint, listTechnicians, restoreComplaint, sendInspectionToPestec, updateComplaint } from '../lib/reports.functions';
import { complaintStatusLabel, complaintStatusTone, deliveryBadge, levelTone } from '../lib/status';
import { complaintDetailQuery } from '../lib/queries';
import { formatDay } from '../lib/dates';
import { generateSubmissionKey, OFFLINE_SAVED_TOAST, waitingLabel } from '../lib/offline-queue';
import { BackLink, COMPLAINTS } from './BackLink';
import { RecordProblem } from './RecordProblem';
import { PestecResponses } from './PestecResponses';
import { NeedsAttention, requestAnchor } from './complaint-attention';
import { CollapsibleSection, useMinWidth } from './complaint-section';
import { latestNoteLine } from '../lib/note-timeline';
import { NoteComposer, NoteTimeline } from './NoteTimeline';
import { useOfflineSync } from './PendingSyncDrawer';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import type { ComplaintSummary, RequestView, TeamMember } from '../lib/reports.types';
import { Link } from '@tanstack/react-router';
import { Archive, ArchiveRestore, ClipboardList, Clock, ExternalLink, FileText, Loader2, Lock, MapPin, MessageSquare, MoreHorizontal, Navigation, Pencil, Plus, Printer, Send, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { signLabels } from '../lib/sign-levels';
import { complaintNeedsPin, noRequestReason, RELATED_LIMIT, waitsToBeSent } from '../lib/case-file-logic';
import { generateComplaintFormPdf } from '../lib/complaint-print-pdf';
import { ComplaintMiniMap } from './ComplaintMiniMap';
import { ComplaintLocationCard } from './ComplaintLocationCard';
import { ActivityAreaDialog } from './ActivityAreaDialog';
import { SENT_NOT_SAVED } from '../lib/baiting-logic';
import type { ActivityView } from '../lib/reports.types';

const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const dateValue = (value?: Date) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '';
type ReportStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';

/** How long saving a note waits for the server. After that it sends by itself. */
const NOTE_WAIT_MS = 20_000;
const touch = 'min-h-tap rounded font-label text-label-md';
const selectClass = 'min-h-tap w-full rounded border border-input bg-surface px-3 font-body text-base sm:text-body-sm';

const hasActivity = (request: RequestView) => Boolean(request.hasLoggedActivity) || request.pestsObserved.length > 0 || request.observedRodentActivity.length > 0;

const OnlyNewest = ({ what }: { what: string }) => <p className="font-body text-body-sm text-muted-foreground tabular-nums">Only the newest {RELATED_LIMIT} {what} are shown.</p>;

export function ComplaintDetail({
  id,
  onEdit,
  onInspect,
  onArchived,
}: {
  id: string;
  onEdit: () => void;
  onInspect: () => void;
  onArchived: () => void;
}) {
  const bar = useToastClearance();
  const queryClient = useQueryClient();
  const { isOnline, saveNote, pendingForComplaint, savesToDevice, setDrawerOpen } = useOfflineSync();
  const [note, setNote] = useState('');
  const [printing, setPrinting] = useState(false);
  const [areaDialogOpen, setAreaDialogOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<ActivityView | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  // Matches Tailwind's `lg`, where the page splits into two columns.
  const wide = useMinWidth(1024);
  const noteSubmissionKeyRef = useRef<string | null>(null);
  const details = useQuery(complaintDetailQuery(id));
  const team = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians(), staleTime: 30_000 });
  const complaint = details.data?.complaint;
  const invalidate = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['complaints'] })]);
  // Archiving hides a complaint's activity from Review, and restoring brings it back.
  const invalidateWithReview = () => Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['review'] })]);
  const save = async (data: { status?: ReportStatus; assignedInspectorId?: string; dateAssigned?: string | null; dateClosed?: string | null }) => {
    if (!complaint) return;
    try {
      await updateComplaint({ data: { id: complaint.id, ...data } }); await invalidate();
      toast.success(data.status === 'Closed' ? 'Complaint closed. Date closed set to today; change it below if needed.' : 'Complaint updated.');
    }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update this complaint.'); }
  };
  const addNote = async () => {
    const trimmed = note.trim();
    if (!complaint || !trimmed || savingNote) return false;
    const submissionKey = noteSubmissionKeyRef.current ?? generateSubmissionKey();
    noteSubmissionKeyRef.current = submissionKey;
    const noteDate = dateValue(new Date());
    setSavingNote(true);
    try {
      const saved = await saveNote({
        submissionKey,
        complaintId: complaint.id,
        complaintNumber: complaint.complaintId,
        location: complaint.address,
        payload: { complaintId: complaint.id, note: trimmed, noteDate },
      }, NOTE_WAIT_MS);
      setNote('');
      noteSubmissionKeyRef.current = null;
      if (saved === 'waiting') {
        // Without storage, the offline provider shows its own warning.
        if (savesToDevice) toast.info(isOnline ? 'Saved on this phone. It sends by itself soon.' : OFFLINE_SAVED_TOAST);
        return true;
      }
      await queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', id] });
      toast.success('Field note added.');
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the note.');
      return false;
    } finally {
      setSavingNote(false);
    }
  };
  const resend = async (requestId: string) => {
    try {
      const result = await sendInspectionToPestec({ data: { requestId } });
      if (result.sent) toast.success('Baiting request emailed to Pestec.');
      else if (result.reason === 'test_inbox') toast.info('Sent to the test address only. Nothing went to Pestec, and the request is still Not sent.');
      else if (result.reason === 'no_recipient') toast.warning('Add a Pestec email in Settings before sending.');
      else if (result.reason === 'sent_not_saved') toast.warning(SENT_NOT_SAVED);
      else toast.info('This request is already sent or could not be sent.');
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['complaints'] }), queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', id] }), queryClient.invalidateQueries({ queryKey: ['review'] })]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not send the baiting request.'); }
  };
  const archive = async () => {
    if (!complaint) return;
    try { await archiveComplaint({ data: { id: complaint.id } }); toast.success('Complaint archived.'); await invalidateWithReview(); onArchived(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not archive the complaint.'); }
  };
  const restore = async () => {
    if (!complaint) return;
    try { await restoreComplaint({ data: { id: complaint.id } }); toast.success('Complaint restored.'); await invalidateWithReview(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not restore the complaint.'); }
  };
  const printForm = async () => {
    if (!complaint || !details.data) return;
    setPrinting(true);
    try {
      const inspectorMember = (team.data ?? []).find((member: TeamMember) => member.id === complaint.assignedInspector[0]);
      const pdfBytes = await generateComplaintFormPdf({
        complaint,
        inspectorName: inspectorMember?.name || inspectorMember?.email || 'Unassigned',
        notes: details.data.notes,
        activityAreas: details.data.activityAreas,
        requests: details.data.requests,
      });
      const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `eh-complaint-${complaint.complaintId || complaint.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.success('EH Complaint Form PDF downloaded (zero complainant PII).');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not generate printable PDF.');
    } finally {
      setPrinting(false);
    }
  };

  if (details.isPending) return (
    <div className="animate-pulse space-y-4">
      <div className="min-h-tap w-44 rounded bg-muted" />
      <div className="h-56 rounded bg-muted" />
      <div className="grid gap-6 lg:grid-cols-12"><div className="h-48 rounded bg-muted lg:col-span-7" /><div className="h-32 rounded bg-muted lg:col-span-5" /></div>
    </div>
  );
  if (details.isError || !complaint) return <RecordProblem kind="complaint" error={details.error} onRetry={() => void details.refetch()} />;

  const recordFields: [string, string, boolean][] = ([
    ['311 case number', complaint.caseNumber, false],
    ['Complaint type', complaint.complaintType.split('/').at(-1)?.trim() ?? complaint.complaintType, false],
    ['Location type', complaint.locationType, false],
    ['Location ID', complaint.locationId, false],
    ['Method received', complaint.methodReceived, false],
    ['Unit / block-lot', [complaint.unitNumber, complaint.blockLot].filter(Boolean).join(' · '), false],
    ['Census tract', complaint.censusTract, false],
    ['Facility', complaint.facilityName, true],
    ['Permit owner', complaint.facilityOwnership, true],
    ['Facility contact', [complaint.facilityContactName, complaint.facilityContactPhone, complaint.facilityContactEmail].filter(Boolean).join(' · '), true],
  ] as [string, string | null | undefined, boolean][]).filter((field): field is [string, string, boolean] => Boolean(field[1]));
  const hasRecordFields = recordFields.length > 0 || Boolean(complaint.facilityWebsite);
  const directions = complaintDirectionsUrl(complaint);
  const inspector = (team.data ?? []).find((member: TeamMember) => member.id === complaint.assignedInspector[0]);
  const assignmentSummary = [complaintStatusLabel(complaint.status), complaint.assignedInspector[0] ? (inspector?.name || inspector?.email || 'Assigned') : 'Unassigned'].join(' · ');
  const recordSummary = [complaint.complaintType.split('/').at(-1)?.trim(), complaint.caseNumber && `311 #${complaint.caseNumber}`].filter(Boolean).join(' · ');
  const { requests, notes, access, activityAreas, location, capped } = details.data;
  const foundAreas = activityAreas.filter(area => !area.noActivityObserved);
  const archived = complaint.archived;
  const needsPin = complaintNeedsPin(complaint);
  const pendingItems = pendingForComplaint(id);
  // The note being saved is still in the box, so it isn't listed as waiting too.
  const pendingNotes = pendingItems.filter(item => item.kind === 'complaint_note').filter(item => !(savingNote && item.submissionKey === noteSubmissionKeyRef.current));
  const notesSummary = [
    notes.length ? `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : 'No notes',
    latestNoteLine(notes),
    pendingNotes.length && `${pendingNotes.length} not synced`,
    note.trim() && 'Unsaved draft',
  ].filter(Boolean).join(' · ');
  const pendingActivity = pendingItems.filter(item => item.kind !== 'complaint_note');

  const noRequest = requests.length === 0 && activityAreas.length > 0 ? noRequestReason(activityAreas, { archived, isSupervisor: access.isSupervisor }) : null;

  const activitySection = (
    <>
      <section className="space-y-3 sm:space-y-4" aria-labelledby="technician-activity">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="technician-activity" className="font-headline text-headline-sm">Technician activity</h2>
            <p className="font-body text-body-sm text-muted-foreground tabular-nums">
              {foundAreas.length} {foundAreas.length === 1 ? 'activity' : 'activities'} · {requests.length} {requests.length === 1 ? 'baiting request' : 'baiting requests'}
            </p>
          </div>
          <span className="font-label text-label-sm text-muted-foreground">A supervisor reviews activity and sends it to Pestec</span>
        </div>
        {pendingActivity.length > 0 && (
          <div role="status" className="space-y-2 rounded-lg border border-border bg-warning/55 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-2 font-label text-label-md text-warning-foreground tabular-nums">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                {pendingActivity.length} offline {pendingActivity.length === 1 ? 'report' : 'reports'} waiting to sync
              </p>
              <Button type="button" variant="outline" className="min-h-tap bg-surface font-label text-label-md text-foreground" onClick={() => setDrawerOpen(true)}>
                View Pending Sync
              </Button>
            </div>
            {pendingActivity.map(item => (
              <div key={item.submissionKey} className="rounded border bg-surface px-3 py-2 font-body text-body-sm">
                <p className="font-label text-label-md text-foreground">{item.summary}</p>
                <p className="mt-0.5 font-body text-body-sm text-muted-foreground tabular-nums">
                  {item.status === 'failed' ? 'Didn’t sync' : item.status === 'syncing' ? 'Syncing now' : waitingLabel(item)}
                  {item.files.length > 0 ? ` · ${item.files.length} ${item.files.length === 1 ? 'photo' : 'photos'} stored on device` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
        {capped.activity && <OnlyNewest what="activity records" />}
        {activityAreas.length === 0 && requests.length > 0 && (
          <p className="rounded-lg border border-dashed bg-surface p-4 font-body text-body-sm text-muted-foreground">No activity logged on this complaint. Its baiting requests are below.</p>
        )}
        {activityAreas.length === 0 && requests.length === 0 && pendingActivity.length === 0 && (
          <div className="rounded-lg border border-dashed bg-surface px-5 py-8 text-center">
            <p className="font-label text-label-lg">No activity logged yet</p>
            <p className="mt-1 font-body text-body-sm text-muted-foreground">Log the activity you find. A supervisor reviews it and sends the baiting request.</p>
            <PlainTooltip label="Restore complaint to log activity" disabled={!archived} wrapDisabled>
              <Button variant="outline" className={`mt-4 ${touch}`} onClick={onInspect} disabled={archived}><ClipboardList className="h-4 w-4" aria-hidden="true" />Log activity</Button>
            </PlainTooltip>
          </div>
        )}
        {activityAreas.length > 0 && (
          <div className="space-y-3">
            {activityAreas.map(area => (
              <article key={area.id} className="rounded-lg border bg-surface p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-label text-label-lg text-foreground">{area.location || complaint.address}</p>
                    <p className="mt-0.5 font-body text-body-sm text-muted-foreground tabular-nums">
                      {[area.locationType, area.crossStreet ? `Cross: ${area.crossStreet}` : '', area.zipCode].filter(Boolean).join(' · ') || 'San Francisco'}
                    </p>
                  </div>
                  {area.state && area.state !== 'unsent' && <Badge tone="plain">{area.state === 'sent' ? 'Sent to Pestec' : 'On a request'}</Badge>}
                  {area.state !== 'sent' && area.coveredBy && (
                    <span className="inline-flex items-center gap-1">
                      <Badge tone="plain">Covered by {area.coveredBy.requestNumber || 'a request'}</Badge>
                      <RichTooltip
                        title="Covered by another request"
                        description="An existing baiting request already covers this spot, so no duplicate request is queued."
                        label="About covered activity"
                      />
                    </span>
                  )}
                  {area.noActivityObserved && <Badge tone="quiet">No activity found</Badge>}
                  {area.activityLevel && (
                    <Badge tone={levelTone(area.activityLevel)}>{area.activityLevel}</Badge>
                  )}
                </div>
                {area.pests.length > 0 && <p className="mt-2 font-body text-body-sm text-foreground"><span className="font-label text-label-sm text-muted-foreground">Seen: </span>{area.pests.join(', ')}</p>}
                {area.pestDetails.map(line => <p key={line} className="mt-1 font-body text-body-sm text-foreground">{line}</p>)}
                {area.signsObserved.length > 0 && (
                  <p className="mt-2 font-body text-body-sm text-foreground">
                    <span className="font-label text-label-sm text-muted-foreground">Signs: </span>
                    {signLabels(area.signsObserved, area.signLevels).join(', ')}
                  </p>
                )}
                {area.details && (
                  <p className="mt-1.5 whitespace-pre-wrap font-body text-body-sm text-muted-foreground">{area.details}</p>
                )}
                {area.photos.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {area.photos.slice(0, 6).map((photo, idx) => (
                      <a
                        key={`${photo.url}-${idx}`}
                        href={photo.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-lg border"
                      >
                        <img src={photo.url} alt={photo.filename || `Area photo ${idx + 1}`} className="h-14 w-14 object-cover" />
                      </a>
                    ))}
                    {area.photos.length > 6 && (
                      <span className="inline-flex h-14 items-center rounded-lg border px-2.5 font-label text-label-sm text-muted-foreground tabular-nums">
                        +{area.photos.length - 6} more
                      </span>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {!archived && (
                    <>
                      {access.isSupervisor && waitsToBeSent(area) && (
                        <Button asChild size="sm" className={touch}>
                          <Link to="/review" search={{ area: area.id }}>
                            <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Check and send
                          </Link>
                        </Button>
                      )}
                      {access.canEdit && area.state === 'unsent' && !area.noActivityObserved && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={touch}
                        onClick={() => {
                          setEditingArea(area);
                          setAreaDialogOpen(true);
                        }}
                      >
                        <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      )}
                    </>
                  )}
                  {area.latitude !== null && area.longitude !== null && (
                    <Button asChild variant="ghost" size="sm" className={touch}>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${area.latitude},${area.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Map pin
                      </a>
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {(requests.length > 0 || noRequest) && (
        <section className="space-y-3 sm:space-y-4" aria-labelledby="baiting-requests">
          <h2 id="baiting-requests" className="font-headline text-headline-sm">Baiting requests</h2>
          {capped.requests && <OnlyNewest what="requests" />}
          {requests.map(request => <RequestCard key={request.id} request={request} fallbackAddress={complaint.address} complaintId={id} isSupervisor={access.isSupervisor} onSend={() => void resend(request.id)} />)}
          {noRequest && (
            <div className="rounded-lg border border-dashed bg-surface p-4 sm:p-5">
              <p className="font-label text-label-lg">{noRequest.title}</p>
              <p className="mt-1 font-body text-body-sm text-muted-foreground">{noRequest.detail}</p>
            </div>
          )}
        </section>
      )}
    </>
  );
  const notesSection = (
    <CollapsibleSection title="Inspector notes" icon={<MessageSquare />} summary={notesSummary} defaultOpen={wide}>
      <NoteComposer
        count={notes.length}
        value={note}
        onChange={value => { setNote(value); if (!value.trim()) noteSubmissionKeyRef.current = null; }}
        onSave={addNote}
        saving={savingNote}
        disabled={archived}
        saveLabel={isOnline ? 'Save note' : 'Save note offline'}
      />
      <div className="mt-5 space-y-5">
        {pendingNotes.map(item => (
          <article key={item.submissionKey} className="rounded-lg border border-border bg-warning/35 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone={item.status === 'failed' ? 'danger' : item.status === 'syncing' ? 'plain' : 'caution'}>
                {item.status === 'failed' ? 'Didn’t sync' : item.status === 'syncing' ? 'Syncing' : waitingLabel(item)}
              </Badge>
              <Button type="button" variant="ghost" className="min-h-tap px-2 font-label text-label-sm text-link underline" onClick={() => setDrawerOpen(true)}>
                Pending Sync
              </Button>
            </div>
            <p className="mt-1 whitespace-pre-wrap font-body text-body-sm leading-6">{item.payload.note}</p>
            <p className="mt-1 font-body text-body-sm text-muted-foreground tabular-nums">{formatDay(item.payload.noteDate)} · Field Note ({savesToDevice ? 'saved on this device' : 'only in this tab'})</p>
          </article>
        ))}
        {capped.notes && <OnlyNewest what="notes" />}
        {notes.length > 0 && <NoteTimeline notes={notes} />}
        {!notes.length && !pendingNotes.length && <p className="font-body text-body-sm text-muted-foreground">No inspector notes yet.</p>}
      </div>
    </CollapsibleSection>
  );
  const placeSection = (
    <>
      <ComplaintLocationCard complaint={complaint} location={location} canEdit={access.canEdit && !archived} />
      <ComplaintMiniMap
        complaint={complaint}
        activityAreas={activityAreas}
        canEdit={access.canEdit && !archived}
        onPlacePin={onEdit}
      />
  
      <CollapsibleSection title="Assignment" icon={<UserRound />} summary={assignmentSummary}>
        {!access.canEdit && !archived && <p className="mb-4 flex items-start gap-2 rounded bg-muted/60 p-3 font-body text-body-sm text-muted-foreground"><Lock className="mt-0.5 h-4 w-4 shrink-0" />Only the assigned inspector or a supervisor can change these.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><label className="font-label text-label-md" htmlFor="status">Review status</label><select id="status" value={complaint.status} disabled={!access.canEdit} onChange={event => void save({ status: event.target.value as ReportStatus })} className={`${selectClass} disabled:cursor-not-allowed disabled:opacity-60`}>{['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed'].map(item => <option key={item} value={item}>{complaintStatusLabel(item)}</option>)}</select></div>
          <div className="space-y-1.5"><label className="font-label text-label-md" htmlFor="inspector">Assigned inspector</label><select id="inspector" value={complaint.assignedInspector[0] ?? ''} disabled={!access.canEdit} onChange={event => { if (event.target.value) void save({ assignedInspectorId: event.target.value }); }} className={`${selectClass} disabled:cursor-not-allowed disabled:opacity-60`}>{!complaint.assignedInspector[0] && <option value="">Unassigned</option>}{(team.data ?? []).map((member: TeamMember) => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}</select></div>
          <div className={`space-y-1.5 ${complaint.status === 'Closed' ? '' : 'sm:col-span-2'}`}><label htmlFor="date-assigned" className="font-label text-label-md">Date assigned</label><DatePicker id="date-assigned" className="min-h-tap rounded bg-surface" disabled={!access.canEdit} value={toDate(complaint.dateAssigned)} onChange={date => void save({ dateAssigned: dateValue(date) || null })} /></div>
          {complaint.status === 'Closed' && <div className="space-y-1.5"><label htmlFor="date-closed" className="font-label text-label-md">Date closed</label><DatePicker id="date-closed" className="min-h-tap rounded bg-surface" disabled={!access.canEdit} value={toDate(complaint.dateClosed)} onChange={date => void save({ dateClosed: dateValue(date) || null })} /></div>}
          <p className="font-body text-body-sm text-muted-foreground sm:col-span-2">Program: {complaint.assignedProgram || 'Healthy Housing and Vector Control'}</p>
        </div>
      </CollapsibleSection>
    </>
  );
  const recordSection = (hasRecordFields || complaint.sourceDocuments.length > 0) && (
    <CollapsibleSection title="Complaint record" icon={<FileText />} summary={recordSummary} defaultOpen>
      {hasRecordFields && (
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          {recordFields.map(([label, value, wideField]) => <Detail key={label} label={label} value={value} className={wideField ? 'col-span-2 sm:col-span-3' : ''} />)}
          {complaint.facilityWebsite && <div className="col-span-2 min-w-0 sm:col-span-3"><p className="font-label text-label-sm text-muted-foreground">Business website</p><a href={complaint.facilityWebsite} target="_blank" rel="noreferrer" className="mt-1 block break-all py-1 font-body text-body-sm font-medium text-primary underline-offset-4 hover:underline">{complaint.facilityWebsite}</a></div>}
        </div>
      )}
      {complaint.sourceDocuments.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{complaint.sourceDocuments.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-tap max-w-full items-center gap-2 rounded border px-3 py-2 font-label text-label-md text-primary hover:bg-muted sm:min-h-0"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{file.filename || 'Source form'}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" /></a>)}</div>}
    </CollapsibleSection>
  );

  return (
    <div className="space-y-4 sm:space-y-6 sm:pb-12">
      <div className="flex items-center justify-between gap-3">
        <BackLink record={`/complaints/${id}`} fallback={COMPLAINTS} />
        {/* Only supervisors archive or restore (spec section 2); the server checks too. */}
        {access.isSupervisor && !archived && (
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" className={`-mr-3 text-muted-foreground ${touch}`}><Archive className="h-4 w-4" />Archive</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle className="font-headline text-headline-sm">Archive this complaint?</AlertDialogTitle><AlertDialogDescription className="font-body text-body-sm">Technicians can no longer see it, or its notes and activity. Its baiting requests stay as they are. Supervisors can find it under the Archived filter and restore it.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel className={touch}>Keep active</AlertDialogCancel><AlertDialogAction className={touch} onClick={archive}>Archive complaint</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      {archived && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/60 p-4 font-body text-body-sm">
          <p className="flex items-start gap-2.5 font-label text-label-md"><Archive className="mt-0.5 h-4 w-4 shrink-0" />This complaint is archived. Technicians can't see it. Restore it to make changes.</p>
          {access.isSupervisor && <Button variant="outline" className={`bg-surface ${touch}`} onClick={() => void restore()}><ArchiveRestore className="h-4 w-4" />Restore</Button>}
        </div>
      )}

      <section className="space-y-4 rounded border border-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-mono-sm font-semibold tracking-wide text-primary tabular-nums">{complaint.complaintId}</p>
              <Badge tone={complaintStatusTone(complaint.status, archived)}>{archived ? 'Archived' : complaintStatusLabel(complaint.status)}</Badge>
              {archived && (
                <RichTooltip
                  title="Archived complaint"
                  description="Hidden from technicians along with its notes and activity. Existing baiting requests stay as they are."
                  label="About archived complaints"
                />
              )}
            </div>
            <h1 className="mt-1 break-words font-headline text-headline-md tracking-tight sm:text-headline-lg">{complaint.address || 'Complaint report'}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-body-sm text-muted-foreground tabular-nums">
              <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{[complaint.crossStreet, complaint.zipCode].filter(Boolean).join(' · ') || 'San Francisco'}</span>
              {complaint.dateReceived && <span>Received {formatDay(complaint.dateReceived)}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {directions
              ? <Button asChild variant="outline" className="min-h-tap flex-1 font-label text-label-md sm:flex-none"><a href={directions} onClick={directionsFromHere} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" aria-hidden="true" />Directions</a></Button>
              : <PlainTooltip label="Add an address to get directions" wrapDisabled><Button variant="outline" className="min-h-tap flex-1 font-label text-label-md sm:flex-none" disabled><Navigation className="h-4 w-4" aria-hidden="true" />No address</Button></PlainTooltip>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="min-h-tap font-label text-label-md sm:hidden" disabled={printing}>
                  {printing ? <Loader2 className="animate-spin" aria-hidden="true" /> : <MoreHorizontal aria-hidden="true" />}
                  {printing ? 'Building PDF...' : 'More'}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem className="min-h-tap px-3 font-label text-label-md focus:bg-muted focus:text-foreground" onSelect={() => void printForm()}><Printer aria-hidden="true" />Print form</DropdownMenuItem>
                {access.canEdit && <DropdownMenuItem className="min-h-tap px-3 font-label text-label-md focus:bg-muted focus:text-foreground" onSelect={onEdit}><Pencil aria-hidden="true" />Edit</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" className="hidden min-h-tap font-label text-label-md sm:inline-flex" onClick={() => void printForm()} disabled={printing}>
              {printing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Printer className="h-4 w-4" aria-hidden="true" />}
              {printing ? 'Building PDF...' : 'Print form'}
            </Button>
            {access.canEdit && (
              <Button variant="outline" className="hidden min-h-tap font-label text-label-md sm:inline-flex" onClick={onEdit}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </Button>
            )}
            {/* On phones the fixed bottom bar carries Log activity, so the header keeps one full-width button. */}
            <PlainTooltip label="Restore complaint to log activity" disabled={!archived} wrapDisabled>
              <Button className="hidden min-h-tap font-label text-label-md sm:inline-flex" onClick={onInspect} disabled={archived}><ClipboardList className="h-4 w-4" aria-hidden="true" />Log activity</Button>
            </PlainTooltip>
          </div>
        </div>
        <ReportedDetails text={complaint.complaintDetails} />
      </section>

      {needsPin && !archived && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/50 bg-warning/15 p-4 font-body text-body-sm">
          <p className="flex items-start gap-2 font-label text-label-md">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" aria-hidden="true" />
            <span>This complaint is marked <strong>Needs Pin</strong> and will not appear on the San Francisco Activity Map until a pin is placed.</span>
          </p>
          {access.canEdit && (
            <Button variant="outline" className={`bg-surface ${touch}`} onClick={onEdit}>
              <MapPin className="h-4 w-4" aria-hidden="true" />
              Place pin on map
            </Button>
          )}
        </div>
      )}

      <NeedsAttention requests={requests} />

      {/* Wide screens: 12-column grid (left 7: activity, record, notes; right 5: location, map, assignment). Phones/tablets: single column. */}
      {wide ? (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-7">{activitySection}{recordSection}{notesSection}</div>
          <aside className="min-w-0 space-y-6 lg:col-span-5">{placeSection}</aside>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-6">{recordSection}{notesSection}{activitySection}{placeSection}</div>
      )}

      {/* Phones: keep the main action in reach. Sits above the layout's bottom nav when there is one. */}
      <div ref={bar} className="fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-surface/95 px-4 pt-3 backdrop-blur supports-[backdrop-filter]:bg-surface/85 sm:hidden" style={{ paddingBottom: 'calc(0.75rem + max(0px, env(safe-area-inset-bottom) - var(--bottom-nav-h, 0px)))' }}>
        <PlainTooltip label="Restore complaint to log activity" disabled={!archived} wrapDisabled>
          <Button className="min-h-tap w-full font-label text-label-md" onClick={onInspect} disabled={archived}><ClipboardList className="h-4 w-4" aria-hidden="true" />Log activity</Button>
        </PlainTooltip>
      </div>

      {editingArea && <ActivityAreaDialog
        open={areaDialogOpen}
        onOpenChange={setAreaDialogOpen}
        complaint={complaint}
        area={editingArea}
        onSaved={async () => {
          await queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', id] });
          await queryClient.invalidateQueries({ queryKey: ['complaints'] });
          await queryClient.invalidateQueries({ queryKey: ['review'] });
        }}
      />}
    </div>
  );
}

/** What the caller reported. Long reports fold, so the buttons under them stay in reach. */
function ReportedDetails({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 280 || text.split('\n').length > 5;
  return (
    <div className="rounded border border-border bg-muted/55 px-4 py-3">
      <h2 className="mb-1 font-label text-label-sm text-muted-foreground">What was reported</h2>
      <p className={`max-w-prose whitespace-pre-wrap font-body text-body-sm leading-6 ${long && !open ? 'line-clamp-5' : ''}`}>{text || 'No details entered.'}</p>
      {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-tap items-center font-label text-label-md text-link underline underline-offset-2">{open ? 'Show less' : 'Show all'}</button>}
    </div>
  );
}

function RequestCard({ request, fallbackAddress, complaintId, isSupervisor, onSend }: { request: RequestView; fallbackAddress: string; complaintId: string; isSupervisor: boolean; onSend: () => void }) {
  const activity = hasActivity(request);
  // One pill for delivery. A request with no activity was never going to Pestec.
  const delivery = deliveryBadge(request);
  const canSend = isSupervisor && activity && (request.status !== 'Sent to Pestec' || request.needsResend);
  return (
    <article id={requestAnchor(request.id)} className="scroll-mt-24 rounded-lg border bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {request.requestNumber && <p className="font-mono text-mono-sm font-semibold tracking-wide text-primary tabular-nums">{request.requestNumber}</p>}
          <p className="break-words font-label text-label-lg">{request.locationOfSewer || fallbackAddress}</p>
          <p className="mt-1 font-body text-body-sm text-muted-foreground tabular-nums">Observed {formatDay(request.dateActivityObserved)} · {[...request.pestsObserved, ...signLabels(request.observedRodentActivity, request.signLevels)].join(', ') || (activity ? 'Sign not recorded' : 'No activity recorded')}</p>
        </div>
        <Badge tone={activity ? delivery.tone : 'quiet'}>{activity ? delivery.label : 'No activity observed'}</Badge>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 font-body text-body-sm">
        <Detail label="Overall activity level" value={request.activityLevel} />
        <Detail label="Tree wells / catch basins" value={`${request.treeWellsWithActivity ?? '-'} / ${request.catchBasinsWithActivity ?? '-'}`} />
        <Detail label="Food or garbage sources" value={request.foodAndGarbageSources} className="col-span-2 sm:col-span-1" />
        <Detail label="Harborage" value={request.harborageSitesObserved} className="col-span-2 sm:col-span-1" />
      </div>
      {canSend && <Button variant="outline" className={`mt-4 w-full sm:w-auto ${touch}`} onClick={onSend}><Send className="h-4 w-4" />{request.status === 'Sent to Pestec' ? 'Send to Pestec again' : 'Send to Pestec'}</Button>}
      {request.photosOrMaps.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{request.photosOrMaps.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-tap max-w-full items-center gap-2 rounded border px-3 py-2 font-label text-label-md text-primary hover:bg-muted sm:min-h-0"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{file.filename || `Photo ${index + 1}`}</span></a>)}</div>}
      <PestecResponses request={request} complaintId={complaintId} isSupervisor={isSupervisor} />
    </article>
  );
}

function Detail({ label, value, className = '' }: { label: string; value: string | number | null | undefined; className?: string }) {
  return <div className={`min-w-0 ${className}`}><p className="font-label text-label-sm text-muted-foreground">{label}</p><p className="mt-1 break-words font-body text-body-sm font-medium tabular-nums">{value || '-'}</p></div>;
}
