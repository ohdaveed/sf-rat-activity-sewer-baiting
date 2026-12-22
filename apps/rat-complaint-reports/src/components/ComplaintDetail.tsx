import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { DatePicker } from '@project/components/ui/date-picker';
import { Textarea } from '@project/components/ui/textarea';
import { addComplaintNote, archiveComplaint, listTechnicians, restoreComplaint, sendInspectionToPestec, updateComplaint } from '../lib/reports.functions';
import { complaintStatusClass, requestStatusClass } from '../lib/status';
import { complaintDetailQuery } from '../lib/queries';
import { formatDay } from '../lib/dates';
import { generateSubmissionKey, isOfflineOrNetworkError, OFFLINE_SAVED_TOAST } from '../lib/offline-queue';
import { PestecResponses } from './PestecResponses';
import { NeedsAttention, isDemoOnly, requestAnchor } from './complaint-attention';
import { CollapsibleSection } from './complaint-section';
import { useOfflineSync } from './PendingSyncDrawer';
import type { ComplaintSummary, RequestView, TeamMember } from '../lib/reports.types';
import { ArrowLeft, Archive, ArchiveRestore, ClipboardList, Clock, ExternalLink, FileText, Loader2, Lock, MapPin, MessageSquare, Navigation, Pencil, Plus, Printer, Send, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { activityLevelBadgeClass } from '../lib/map-pins';
import { complaintNeedsPin } from '../lib/case-file-logic';
import { generateComplaintFormPdf } from '../lib/complaint-print-pdf';
import { ComplaintMiniMap } from './ComplaintMiniMap';
import { ActivityAreaDialog } from './ActivityAreaDialog';
import type { ActivityView } from '../lib/reports.types';

const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const dateValue = (value?: Date) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '';
type ReportStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';

// Phones get 44px controls; sm+ keeps the compact shadcn sizes.
const touch = 'h-11 sm:h-9';
const selectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:h-10 sm:text-sm';

/** Google Maps directions to the complaint: the pin when there is one, otherwise the address. */
function directionsUrl(complaint: ComplaintSummary) {
  if (complaint.latitude !== null && complaint.longitude !== null) return `https://www.google.com/maps/dir/?api=1&destination=${complaint.latitude},${complaint.longitude}`;
  if (!complaint.address) return '';
  const place = [complaint.address, 'San Francisco, CA', complaint.zipCode].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;
}

const hasActivity = (request: RequestView) => request.pestsObserved.length > 0 || request.observedRodentActivity.length > 0;

export function ComplaintDetail({
  id,
  onBack,
  onEdit,
  onInspect,
  onRequestBaitingForArea,
  onArchived,
}: {
  id: string;
  onBack: () => void;
  onEdit: () => void;
  onInspect: () => void;
  onRequestBaitingForArea: (areaId: string) => void;
  onArchived: () => void;
}) {
  const queryClient = useQueryClient();
  const { isOnline, enqueueNote, pendingForComplaint, setDrawerOpen } = useOfflineSync();
  const [note, setNote] = useState('');
  const [printing, setPrinting] = useState(false);
  const [areaDialogOpen, setAreaDialogOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<ActivityView | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const noteSubmissionKeyRef = useRef<string | null>(null);
  const details = useQuery(complaintDetailQuery(id));
  const team = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
  const complaint = details.data?.complaint;
  const invalidate = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['complaints'] })]);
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
    if (!complaint || !trimmed || savingNote) return;
    const submissionKey = noteSubmissionKeyRef.current ?? generateSubmissionKey();
    noteSubmissionKeyRef.current = submissionKey;
    const noteDate = dateValue(new Date());
    setSavingNote(true);
    try {
      if (!isOnline) {
        await enqueueNote({
          submissionKey,
          complaintId: complaint.id,
          complaintNumber: complaint.complaintId,
          location: complaint.address,
          payload: { complaintId: complaint.id, note: trimmed, noteDate },
        });
        setNote('');
        noteSubmissionKeyRef.current = null;
        toast.info(OFFLINE_SAVED_TOAST);
        return;
      }
      await addComplaintNote({ data: { complaintId: complaint.id, note: trimmed, noteDate, submissionKey } });
      setNote('');
      noteSubmissionKeyRef.current = null;
      await queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', id] });
      toast.success('Field note added.');
    } catch (error) {
      if (isOfflineOrNetworkError(error, isOnline)) {
        await enqueueNote({
          submissionKey,
          complaintId: complaint.id,
          complaintNumber: complaint.complaintId,
          location: complaint.address,
          payload: { complaintId: complaint.id, note: trimmed, noteDate },
        });
        setNote('');
        noteSubmissionKeyRef.current = null;
        toast.info(OFFLINE_SAVED_TOAST);
      } else {
        toast.error(error instanceof Error ? error.message : 'Could not save the note.');
      }
    } finally {
      setSavingNote(false);
    }
  };
  const resend = async (requestId: string) => {
    try {
      const result = await sendInspectionToPestec({ data: { requestId } });
      if (result.sent) toast.success('Activity report emailed to Pestec.');
      else if (result.reason === 'test_inbox') toast.info('Sent to the test inbox only. Nothing went to Pestec, and the request is still Not sent.');
      else if (result.reason === 'no_recipient') toast.warning('Add a Pestec email in Settings before sending.');
      else toast.info('This report is already sent or could not be sent.');
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['complaints'] }), queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', id] })]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not send the activity report.'); }
  };
  const archive = async () => {
    if (!complaint) return;
    try { await archiveComplaint({ data: { id: complaint.id } }); toast.success('Complaint archived.'); await invalidate(); onArchived(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not archive the complaint.'); }
  };
  const restore = async () => {
    if (!complaint) return;
    try { await restoreComplaint({ data: { id: complaint.id } }); toast.success('Complaint restored to the active queue.'); await invalidate(); }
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
    <div className="mx-auto max-w-6xl animate-pulse space-y-4">
      <div className="h-11 w-44 rounded bg-muted" />
      <div className="h-56 rounded-2xl bg-muted" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]"><div className="h-48 rounded-2xl bg-muted" /><div className="h-32 rounded-2xl bg-muted" /></div>
    </div>
  );
  if (details.isError || !complaint) return <div className="mx-auto max-w-3xl rounded-2xl border bg-card p-8 text-center"><p className="font-semibold">Could not load this complaint.</p><Button className={`mt-4 ${touch}`} variant="outline" onClick={onBack}>Back to reports</Button></div>;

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
  const directions = directionsUrl(complaint);
  const inspector = (team.data ?? []).find((member: TeamMember) => member.id === complaint.assignedInspector[0]);
  const assignmentSummary = [complaint.status, complaint.assignedInspector[0] ? (inspector?.name || inspector?.email || 'Assigned') : 'Unassigned'].join(' · ');
  const recordSummary = [complaint.complaintType.split('/').at(-1)?.trim(), complaint.caseNumber && `311 #${complaint.caseNumber}`].filter(Boolean).join(' · ');
  const { requests, notes, access, activityAreas } = details.data;
  const archived = complaint.archived;
  const needsPin = complaintNeedsPin(complaint);
  const pendingItems = pendingForComplaint(id);
  const pendingNotes = pendingItems.filter(item => item.kind === 'complaint_note');
  const notesSummary = [
    notes.length ? `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : 'No notes',
    pendingNotes.length && `${pendingNotes.length} not synced`,
    note.trim() && 'Unsaved draft',
  ].filter(Boolean).join(' · ');
  const pendingActivity = pendingItems.filter(item => item.kind !== 'complaint_note');

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-28 sm:space-y-6 sm:pb-12">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" className={`-ml-3 ${touch}`} onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />All complaints</Button>
        {/* Only supervisors archive or restore (spec section 2); the server checks too. */}
        {access.isSupervisor && !archived && (
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" className={`-mr-3 text-muted-foreground ${touch}`}><Archive className="mr-2 h-4 w-4" />Archive</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>Archive this complaint?</AlertDialogTitle><AlertDialogDescription>It leaves the queue for technicians, along with its notes and activity areas. Its baiting requests stay as they are. Supervisors can find it under the Archived filter and restore it.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel className={touch}>Keep active</AlertDialogCancel><AlertDialogAction className={touch} onClick={archive}>Archive complaint</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      {archived && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/60 p-4 text-sm">
          <p className="flex items-start gap-2.5 font-medium"><Archive className="mt-0.5 h-4 w-4 shrink-0" />This complaint is archived. Technicians can't see it. Restore it to make changes.</p>
          {access.isSupervisor && <Button variant="outline" className={`bg-card ${touch}`} onClick={() => void restore()}><ArchiveRestore className="mr-2 h-4 w-4" />Restore</Button>}
        </div>
      )}

      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-xs font-semibold tracking-wide text-primary">{complaint.complaintId}</p>
          <Badge className={complaintStatusClass(complaint.status, archived)}>{archived ? 'Archived' : complaint.status}</Badge>
        </div>
        <h1 className="mt-1 break-words text-2xl font-bold tracking-tight">{complaint.address || 'Complaint report'}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{[complaint.crossStreet, complaint.zipCode].filter(Boolean).join(' · ') || 'San Francisco'}</span>
          {complaint.dateReceived && <span>Received {formatDay(complaint.dateReceived)}</span>}
        </p>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          {directions
            ? <Button asChild variant="outline" className="h-12 sm:h-9"><a href={directions} target="_blank" rel="noreferrer"><Navigation className="mr-2 h-4 w-4" aria-hidden="true" />Directions</a></Button>
            : <Button variant="outline" className="h-12 sm:h-9" disabled><Navigation className="mr-2 h-4 w-4" aria-hidden="true" />No address</Button>}
          <Button variant="outline" className="h-12 sm:h-9" onClick={() => void printForm()} disabled={printing}>
            {printing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Printer className="mr-2 h-4 w-4" aria-hidden="true" />}
            {printing ? 'Building PDF...' : 'Print form'}
          </Button>
          {access.canEdit && (
            <Button variant="outline" className="h-12 sm:h-9" onClick={onEdit}>
              <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
              Edit
            </Button>
          )}
          {/* On phones the fixed bottom bar carries Record inspection, so the header keeps one full-width button. */}
          <Button className="hidden h-9 sm:inline-flex" onClick={onInspect} disabled={archived}><ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />Record inspection</Button>
        </div>
      </section>

      {needsPin && !archived && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/50 bg-warning/15 p-4 text-sm">
          <p className="flex items-start gap-2 font-medium">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" aria-hidden="true" />
            <span>This complaint is marked <strong>Needs Pin</strong> and will not appear on the San Francisco Activity Map until a pin is placed.</span>
          </p>
          {access.canEdit && (
            <Button variant="outline" className={`bg-card ${touch}`} onClick={onEdit}>
              <MapPin className="mr-2 h-4 w-4" aria-hidden="true" />
              Place pin on map
            </Button>
          )}
        </div>
      )}

      <NeedsAttention requests={requests} />

      <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4 sm:space-y-6">
          <section className="space-y-3 sm:space-y-4" aria-labelledby="technician-activity">
            <h2 id="technician-activity" className="text-xl font-bold">Technician activity</h2>
            {pendingActivity.length > 0 && (
              <div role="status" aria-live="polite" className="space-y-2 rounded-2xl border border-border bg-warning/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-2 text-sm font-semibold text-warning-foreground">
                    <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {pendingActivity.length} offline {pendingActivity.length === 1 ? 'report' : 'reports'} waiting to sync
                  </p>
                  <Button type="button" variant="outline" className="min-h-11 bg-card text-foreground" onClick={() => setDrawerOpen(true)}>
                    View Pending Sync
                  </Button>
                </div>
                {pendingActivity.map(item => (
                  <div key={item.submissionKey} className="rounded border bg-card px-3 py-2 text-sm">
                    <p className="font-medium text-foreground">{item.summary}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.status === 'failed' ? 'Needs retry' : item.status === 'syncing' ? 'Syncing now' : 'Waiting for signal'}
                      {item.files.length > 0 ? ` · ${item.files.length} ${item.files.length === 1 ? 'photo' : 'photos'} stored on device` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {requests.length ? requests.map(request => <RequestCard key={request.id} request={request} fallbackAddress={complaint.address} complaintId={id} onSend={() => void resend(request.id)} />) : (
              <div className="rounded-2xl border border-dashed bg-card px-5 py-8 text-center">
                <p className="font-medium">No inspection activity yet</p>
                <p className="mt-1 text-sm text-muted-foreground">A technician can record rodent or cockroach activity from this complaint.</p>
                <Button variant="outline" className={`mt-4 ${touch}`} onClick={onInspect} disabled={archived}><ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />Record inspection</Button>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-sm sm:p-6" aria-labelledby="activity-areas-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="activity-areas-heading" className="font-semibold">
                  Areas with rodent activity ({activityAreas.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Activity areas stay internal until you copy one into a Pestec sewer baiting request.
                </p>
              </div>
              {!archived && (
                <Button
                  type="button"
                  variant="outline"
                  className={touch}
                  onClick={() => {
                    setEditingArea(null);
                    setAreaDialogOpen(true);
                  }}
                >
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Add area
                </Button>
              )}
            </div>

            {activityAreas.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                No rodent activity areas recorded yet. Add one to pin a burrow, tree well, or harborage spot and launch a prefilled sewer baiting request.
              </p>
            ) : (
              <div className="space-y-3">
                {activityAreas.map(area => (
                  <article key={area.id} className="rounded-xl border bg-background p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-foreground">{area.location || complaint.address}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {[area.locationType, area.crossStreet ? `Cross: ${area.crossStreet}` : '', area.zipCode].filter(Boolean).join(' · ') || 'San Francisco'}
                        </p>
                      </div>
                      {area.activityLevel && (
                        <Badge className={activityLevelBadgeClass(area.activityLevel)}>{area.activityLevel}</Badge>
                      )}
                    </div>
                    {area.signsObserved.length > 0 && (
                      <p className="mt-2 text-xs text-foreground">
                        <span className="font-semibold text-muted-foreground">Signs: </span>
                        {area.signsObserved.join(', ')}
                      </p>
                    )}
                    {area.details && (
                      <p className="mt-1.5 whitespace-pre-wrap text-sm text-muted-foreground">{area.details}</p>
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
                          <span className="inline-flex h-14 items-center rounded-lg border px-2.5 text-xs text-muted-foreground">
                            +{area.photos.length - 6} more
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!archived && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            className={touch}
                            onClick={() => onRequestBaitingForArea(area.id)}
                          >
                            <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Request sewer baiting here
                          </Button>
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
                            Edit area
                          </Button>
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

          <CollapsibleSection title="Inspector notes" icon={<MessageSquare />} summary={notesSummary} defaultOpen={false}>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Textarea value={note} onChange={event => { setNote(event.target.value); if (!event.target.value.trim()) noteSubmissionKeyRef.current = null; }} rows={2} disabled={archived || savingNote} className="text-base sm:text-sm" placeholder="Add an internal field note. Do not enter complainant contact details." />
              <Button onClick={() => void addNote()} disabled={archived || savingNote || !note.trim()} className={`sm:self-end ${touch}`}>
                {savingNote ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <MessageSquare className="mr-2 h-4 w-4" aria-hidden="true" />}
                {savingNote ? 'Saving...' : isOnline ? 'Add note' : 'Save note offline'}
              </Button>
            </div>
            <div className="mt-5 space-y-3">
              {pendingNotes.map(item => (
                <article key={item.submissionKey} className="rounded border border-border bg-warning/35 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge className={item.status === 'failed' ? 'border-transparent bg-destructive-soft text-destructive shadow-none' : 'border-transparent bg-accent text-accent-foreground shadow-none'}>
                      {item.status === 'failed' ? 'Needs retry' : item.status === 'syncing' ? 'Syncing' : 'Waiting for signal'}
                    </Badge>
                    <Button type="button" variant="ghost" className="min-h-11 px-2 text-xs text-link underline" onClick={() => setDrawerOpen(true)}>
                      Pending Sync
                    </Button>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{item.payload.note}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDay(item.payload.noteDate)} · Field Note (saved on this device)</p>
                </article>
              ))}
              {notes.length ? notes.map(item => <article key={item.id} className="border-l-2 border-primary/25 pl-4"><p className="whitespace-pre-wrap text-sm leading-6">{item.note}</p><p className="mt-1 text-xs text-muted-foreground">{formatDay(item.noteDate)} · {item.noteType}</p></article>) : (!pendingNotes.length && <p className="text-sm text-muted-foreground">No inspector notes yet.</p>)}
            </div>
          </CollapsibleSection>
        </div>

        <aside className="min-w-0 space-y-4 sm:space-y-6">
          <ComplaintMiniMap
            complaint={complaint}
            activityAreas={activityAreas}
            canEdit={access.canEdit}
            onPlacePin={onEdit}
          />

          <CollapsibleSection title="Assignment" icon={<UserRound />} summary={assignmentSummary}>
            {!access.canEdit && !archived && <p className="mb-4 flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground"><Lock className="mt-0.5 h-4 w-4 shrink-0" />Only the assigned inspector or a supervisor can change these.</p>}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div className="space-y-1.5"><label className="text-sm font-semibold" htmlFor="status">Review status</label><select id="status" value={complaint.status} disabled={!access.canEdit} onChange={event => void save({ status: event.target.value as ReportStatus })} className={`${selectClass} disabled:cursor-not-allowed disabled:opacity-60`}>{['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed'].map(item => <option key={item}>{item}</option>)}</select></div>
              <div className="space-y-1.5"><label className="text-sm font-semibold" htmlFor="inspector">Assigned inspector</label><select id="inspector" value={complaint.assignedInspector[0] ?? ''} disabled={!access.canEdit} onChange={event => { if (event.target.value) void save({ assignedInspectorId: event.target.value }); }} className={`${selectClass} disabled:cursor-not-allowed disabled:opacity-60`}>{!complaint.assignedInspector[0] && <option value="">Unassigned</option>}{(team.data ?? []).map((member: TeamMember) => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}</select></div>
              <div className="space-y-1.5"><label className="text-sm font-semibold">Date assigned</label><DatePicker className="h-11 sm:h-10" disabled={!access.canEdit} value={toDate(complaint.dateAssigned)} onChange={date => void save({ dateAssigned: dateValue(date) || null })} /></div>
              {complaint.status === 'Closed' && <div className="space-y-1.5"><label className="text-sm font-semibold">Date closed</label><DatePicker className="h-11 sm:h-10" disabled={!access.canEdit} value={toDate(complaint.dateClosed)} onChange={date => void save({ dateClosed: dateValue(date) || null })} /></div>}
              <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-1">Program: {complaint.assignedProgram || 'Healthy Housing and Vector Control'}</p>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Complaint record" icon={<FileText />} summary={recordSummary}>
            {hasRecordFields && (
              <div className="mb-5 grid grid-cols-2 gap-x-4 gap-y-4">
                {recordFields.map(([label, value, wide]) => <Detail key={label} label={label} value={value} className={wide ? 'col-span-2' : ''} />)}
                {complaint.facilityWebsite && <div className="col-span-2 min-w-0"><p className="text-xs font-medium text-muted-foreground">Business website</p><a href={complaint.facilityWebsite} target="_blank" rel="noreferrer" className="mt-1 block break-all py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">{complaint.facilityWebsite}</a></div>}
              </div>
            )}
            <div className="rounded-xl bg-muted/55 p-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Complaint details</p><p className="whitespace-pre-wrap text-sm leading-6">{complaint.complaintDetails || 'No details entered.'}</p></div>
            {complaint.sourceDocuments.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{complaint.sourceDocuments.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm text-primary hover:bg-muted sm:min-h-0"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{file.filename || 'Source form'}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" /></a>)}</div>}
          </CollapsibleSection>
        </aside>
      </div>

      {/* Phones: keep the main action in reach. Sits above the layout's bottom nav when there is one. */}
      <div className="fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-card/95 px-4 pt-3 backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:hidden" style={{ paddingBottom: 'calc(0.75rem + max(0px, env(safe-area-inset-bottom) - var(--bottom-nav-h, 0px)))' }}>
        <Button className="h-12 w-full" onClick={onInspect} disabled={archived}><ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />Record inspection</Button>
      </div>

      <ActivityAreaDialog
        open={areaDialogOpen}
        onOpenChange={setAreaDialogOpen}
        complaint={complaint}
        area={editingArea}
        onSaved={async () => {
          await queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', id] });
          await queryClient.invalidateQueries({ queryKey: ['complaints'] });
        }}
      />
    </div>
  );
}

function RequestCard({ request, fallbackAddress, complaintId, onSend }: { request: RequestView; fallbackAddress: string; complaintId: string; onSend: () => void }) {
  const activity = hasActivity(request);
  const demoOnly = isDemoOnly(request);
  const badge = !activity ? 'No activity observed' : demoOnly ? 'Test send' : request.status;
  const canSend = activity && (request.status !== 'Sent to Pestec' || request.needsResend);
  return (
    <article id={requestAnchor(request.id)} className="scroll-mt-24 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {request.requestNumber && <p className="font-mono text-xs font-semibold tracking-wide text-primary">{request.requestNumber}</p>}
          <p className="break-words font-semibold">{request.locationOfSewer || fallbackAddress}</p>
          <p className="mt-1 text-sm text-muted-foreground">Observed {formatDay(request.dateActivityObserved)} · {[...request.pestsObserved, ...request.observedRodentActivity].join(', ') || 'No activity recorded'}</p>
        </div>
        <Badge className={requestStatusClass(request.status, activity)}>{badge}</Badge>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <Detail label="Activity level" value={request.activityLevel} />
        <Detail label="Tree wells / catch basins" value={`${request.treeWellsWithActivity ?? '-'} / ${request.catchBasinsWithActivity ?? '-'}`} />
        <Detail label="Food or garbage sources" value={request.foodAndGarbageSources} className="col-span-2 sm:col-span-1" />
        <Detail label="Harborage" value={request.harborageSitesObserved} className="col-span-2 sm:col-span-1" />
      </div>
      {canSend && <Button variant="outline" className={`mt-4 w-full sm:w-auto ${touch}`} onClick={onSend}><Send className="mr-2 h-4 w-4" />{request.status === 'Sent to Pestec' ? 'Send to Pestec again' : 'Send to Pestec'}</Button>}
      {request.photosOrMaps.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{request.photosOrMaps.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm text-primary hover:bg-muted sm:min-h-0"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{file.filename || `Photo ${index + 1}`}</span></a>)}</div>}
      <PestecResponses request={request} complaintId={complaintId} />
    </article>
  );
}

function Detail({ label, value, className = '' }: { label: string; value: string | number | null | undefined; className?: string }) {
  return <div className={`min-w-0 ${className}`}><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-medium">{value || '-'}</p></div>;
}
