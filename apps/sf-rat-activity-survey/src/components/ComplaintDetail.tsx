import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { DatePicker } from '@project/components/ui/date-picker';
import { Input } from '@project/components/ui/input';
import { Checkbox } from '@project/components/ui/checkbox';
import { Textarea } from '@project/components/ui/textarea';
import { addComplaintNote, archiveComplaint, deleteActivityArea, getComplaintDetails, listTechnicians, restoreComplaint, sendInspectionToPestec, updateActivityArea, updateComplaint, updateComplaintNote } from '../lib/reports.functions';
import type { ActivityView, ComplaintSummary, TeamMember } from '../lib/reports.types';
import { ComplaintEditor, type CoreValues } from './ComplaintEditor';
import { ArrowLeft, Archive, Check, ClipboardList, ExternalLink, FileText, MapPin, MessageSquare, Pencil, RotateCcw, Send, X } from 'lucide-react';
import { toast } from 'sonner';

const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const dateValue = (value?: Date) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '';
type ReportStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';
const statusClass = (status: string) => status === 'Closed' ? 'bg-muted text-muted-foreground' : status === 'No Activity' ? 'bg-secondary text-secondary-foreground' : status === 'Request Sent' ? 'bg-accent text-accent-foreground' : 'bg-primary/10 text-primary';
type NoteItem = { id: string; noteDate: string; note: string; noteType: string; authorId: string; authorName: string };
type AreaEdit = { id: string; location: string; crossStreet: string; dateObserved: string; details: string; signsObserved: string[]; activityLevel: string; zipCode: string };

export function ComplaintDetail({ id, userId, isSupervisor, onBack, onInspect, onArchived }: { id: string; userId: string; isSupervisor: boolean; onBack: () => void; onInspect: () => void; onArchived: () => void }) {
  const client = useQueryClient();
  const [note, setNote] = useState('');
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [editText, setEditText] = useState('');
  const [editingComplaint, setEditingComplaint] = useState(false);
  const [editingArea, setEditingArea] = useState<ActivityView | null>(null);
  const details = useQuery({ queryKey: ['complaints', 'detail', id], queryFn: () => getComplaintDetails({ data: { id } }) });
  const team = useQuery({ queryKey: ['staff', 'team'], queryFn: () => listTechnicians() });
  const complaint = details.data?.complaint;
  const refresh = async () => Promise.all([client.invalidateQueries({ queryKey: ['complaints'] }), client.invalidateQueries({ queryKey: ['complaints', 'detail', id] }), client.invalidateQueries({ queryKey: ['baiting'] })]);
  const save = async (data: { status?: ReportStatus; assignedInspectorId?: string | null; dateAssigned?: string | null; dateClosed?: string | null }) => {
    if (!complaint) return;
    try { await updateComplaint({ data: { id: complaint.id, ...data } }); await refresh(); toast.success('Complaint updated.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update this complaint.'); }
  };
  const saveCore = async (values: CoreValues) => {
    if (!complaint) return;
    await updateComplaint({ data: { id: complaint.id, ...values } });
    setEditingComplaint(false); await refresh(); toast.success('Complaint details saved.');
  };
  const saveArea = async (values: AreaEdit) => {
    await updateActivityArea({ data: { ...values, signsObserved: values.signsObserved as ('Droppings' | 'Rub Marks' | 'Gnawing' | 'Damaged Toters' | 'Live Rodent' | 'Burrows' | 'Other')[], activityLevel: values.activityLevel as '' | 'Low' | 'Moderate' | 'High' } });
    setEditingArea(null); await refresh(); toast.success('Activity area updated.');
  };
  const removeArea = async (areaId: string) => {
    try { await deleteActivityArea({ data: { id: areaId } }); await refresh(); toast.success('Activity area deleted.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete this activity area.'); }
  };
  const addNote = async () => {
    if (!complaint || !note.trim()) return;
    try { await addComplaintNote({ data: { complaintId: complaint.id, note } }); setNote(''); await refresh(); toast.success('Field note added.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the note.'); }
  };
  const editNote = async () => {
    if (!editingNote || !editText.trim()) return;
    try { await updateComplaintNote({ data: { id: editingNote.id, note: editText } }); setEditingNote(null); setEditText(''); await refresh(); toast.success('Note updated.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update the note.'); }
  };
  const resend = async (requestId: string) => {
    try { const result = await sendInspectionToPestec({ data: { requestId } }); toast[result.sent ? 'success' : 'warning'](result.sent ? 'Request emailed to Pestec.' : result.reason === 'no_recipient' ? 'Add Pestec recipients in Settings first.' : 'This request could not be sent.'); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not send this request.'); }
  };
  const archive = async () => {
    if (!complaint) return;
    try { await archiveComplaint({ data: { id: complaint.id } }); toast.success('Complaint archived.'); await refresh(); onArchived(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not archive the complaint.'); }
  };
  const restore = async () => {
    if (!complaint) return;
    try { await restoreComplaint({ data: { id: complaint.id } }); toast.success('Complaint restored.'); await refresh(); onBack(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not restore the complaint.'); }
  };

  if (details.isPending) return <div className="mx-auto max-w-5xl animate-pulse space-y-4"><div className="h-8 w-56 rounded bg-muted" /><div className="h-48 rounded-xl bg-muted" /><div className="h-32 rounded-xl bg-muted" /></div>;
  if (details.isError || !complaint) return <div className="mx-auto max-w-3xl rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Could not load this complaint.</p><Button className="mt-4" variant="outline" onClick={onBack}>Back to complaints</Button></div>;
  const canManage = details.data.canManage;
  const canAddNote = !complaint.archived && complaint.status !== 'Closed';

  return <div className="mx-auto max-w-5xl space-y-5 pb-16">
    <div className="flex flex-wrap items-center justify-between gap-3"><Button variant="ghost" className="-ml-3" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />All complaints</Button><div className="flex flex-wrap gap-2">{canManage && !complaint.archived && <><Button variant="outline" onClick={() => setEditingComplaint(true)}><Pencil className="mr-2 h-4 w-4" />Edit complaint</Button><Button variant="outline" onClick={onInspect}><ClipboardList className="mr-2 h-4 w-4" />Add activity area</Button></>}{isSupervisor && (complaint.archived ? <Button variant="outline" onClick={() => void restore()}><RotateCcw className="mr-2 h-4 w-4" />Restore</Button> : <AlertDialog><AlertDialogTrigger asChild><Button variant="outline"><Archive className="mr-2 h-4 w-4" />Archive</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Archive this complaint?</AlertDialogTitle><AlertDialogDescription>Notes and activity areas will be hidden. Linked baiting requests remain available.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep complaint</AlertDialogCancel><AlertDialogAction onClick={() => void archive()}>Archive complaint</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>)}</div></div>
    <section className="rounded-xl border bg-card p-5 sm:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><p className="font-mono text-xs font-semibold tracking-wide text-primary">{complaint.complaintId}</p><h1 className="mt-1 break-words text-2xl font-bold">{complaint.address || 'Complaint report'}</h1><p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"><span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{[complaint.crossStreet, complaint.zipCode].filter(Boolean).join(' · ') || 'San Francisco'}</span><span>Received {complaint.dateReceived || 'date not entered'}</span></p></div><Badge className={statusClass(complaint.archived ? 'Archived' : complaint.status)}>{complaint.archived ? 'Archived' : complaint.status}</Badge></div>
      <div className="mt-6 grid gap-x-8 gap-y-5 border-t pt-5 sm:grid-cols-2 lg:grid-cols-3"><Detail label="311 case number" value={complaint.caseNumber} /><Detail label="Complaint type" value={complaint.complaintType} /><Detail label="Location type" value={complaint.locationType} /><Detail label="Location ID" value={complaint.locationId} /><Detail label="Method received" value={complaint.methodReceived} /><Detail label="Unit / block-lot" value={[complaint.unitNumber, complaint.blockLot].filter(Boolean).join(' · ')} /><Detail label="Facility" value={complaint.facilityName} /><Detail label="Permit owner" value={complaint.facilityOwnership} /><Detail label="Facility contact" value={[complaint.facilityContactName, complaint.facilityContactPhone, complaint.facilityContactEmail].filter(Boolean).join(' · ')} /></div>
      <div className="mt-5 rounded-lg bg-muted/50 p-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Complaint details</p><p className="whitespace-pre-wrap text-sm leading-6">{complaint.complaintDetails || 'No details entered.'}</p></div>
      {complaint.sourceDocuments.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{complaint.sourceDocuments.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-2 rounded-md border px-3 py-2 text-sm text-primary hover:bg-muted"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{file.filename || 'Source form'}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" /></a>)}</div>}
    </section>
    <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">{canManage ? <><div className="space-y-2"><label className="text-sm font-semibold" htmlFor="status">Status</label><select id="status" value={complaint.status} onChange={event => void save({ status: event.target.value as ReportStatus })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed'].map(value => <option key={value}>{value}</option>)}</select></div><div className="space-y-2"><label className="text-sm font-semibold" htmlFor="inspector">Assigned inspector</label><select id="inspector" value={complaint.assignedInspector[0] ?? ''} onChange={event => void save({ assignedInspectorId: event.target.value || null })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Unassigned</option>{(team.data ?? []).map((member: TeamMember) => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}</select></div><div className="space-y-2"><label className="text-sm font-semibold">Date assigned</label><DatePicker value={toDate(complaint.dateAssigned)} onChange={date => void save({ dateAssigned: dateValue(date) || null })} /></div><div className="space-y-2"><label className="text-sm font-semibold">Date closed</label><DatePicker value={toDate(complaint.dateClosed)} onChange={date => void save({ dateClosed: dateValue(date) || null })} /></div></> : <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2"><Detail label="Status" value={complaint.status} /><Detail label="Assigned inspector" value={complaint.assignedInspector.map(userId => (team.data ?? []).find((member: TeamMember) => member.id === userId)?.name).filter(Boolean).join(', ')} /><Detail label="Date assigned" value={complaint.dateAssigned} /><Detail label="Date closed" value={complaint.dateClosed} /></div>}<p className="text-xs text-muted-foreground sm:col-span-2">{canManage ? 'You can edit this complaint because it is assigned to you or you are a supervisor.' : 'Only the assigned technician or a supervisor can edit the complaint.'} · {complaint.assignedProgram || 'Healthy Housing and Vector Control'}</p></section>
    <section className="rounded-xl border bg-card p-5"><div className="mb-4 flex items-center gap-2"><MessageSquare className="h-4 w-4 text-primary" /><h2 className="font-semibold">Dated notes</h2></div>{canAddNote ? <div className="flex flex-col gap-2 sm:flex-row"><Textarea value={note} onChange={event => setNote(event.target.value)} rows={2} placeholder="Add a coverage note. Do not include complainant contact details." /><Button onClick={() => void addNote()} disabled={!note.trim()} className="sm:self-end"><MessageSquare className="mr-2 h-4 w-4" />Add note</Button></div> : <p className="text-sm text-muted-foreground">This complaint is closed or archived. New notes are disabled.</p>}<div className="mt-5 space-y-3">{details.data.notes.length ? details.data.notes.map(item => <article key={item.id} className="rounded-lg border-l-2 border-primary/40 bg-muted/30 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><p className="whitespace-pre-wrap text-sm leading-6">{item.note}</p>{(item.authorId === userId || isSupervisor) && <Button size="sm" variant="ghost" onClick={() => { setEditingNote(item as NoteItem); setEditText(item.note); }}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>}</div><p className="mt-2 text-xs text-muted-foreground">{item.authorName} · {item.noteDate}</p></article>) : <p className="text-sm text-muted-foreground">No notes yet.</p>}</div></section>
    <section className="space-y-3"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Field work</p><h2 className="text-xl font-bold">Activity areas</h2></div>{details.data.activityAreas.length ? details.data.activityAreas.map(area => <article key={area.id} className="rounded-xl border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{area.location}</h3><span className="text-xs text-muted-foreground">Observed {area.dateObserved || 'date not entered'}</span></div>{canManage && !complaint.archived && <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEditingArea(area)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button><AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="ghost" aria-label="Delete activity area"><Archive className="h-4 w-4" /></Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this activity area?</AlertDialogTitle><AlertDialogDescription>This removes the field observation from the complaint.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep activity</AlertDialogCancel><AlertDialogAction onClick={() => void removeArea(area.id)}>Delete area</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>}</div><p className="mt-1 text-sm text-muted-foreground">{[area.crossStreet, area.zipCode, area.activityLevel].filter(Boolean).join(' · ')}</p><p className="mt-2 text-sm">{area.signsObserved.join(', ') || 'No signs selected'}</p>{area.details && <p className="mt-2 whitespace-pre-wrap text-sm">{area.details}</p>}</article>) : <div className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No activity areas recorded. Assigned technicians and supervisors can add field observations.</div>}</section>
    <section className="space-y-3"><div><h2 className="text-xl font-bold">Baiting requests</h2><p className="text-sm text-muted-foreground">Linked requests stay available even when the complaint is archived.</p></div>{details.data.requests.length ? details.data.requests.map(request => <article key={request.id} className="rounded-xl border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{[request.locationOfSewer, request.crossStreet].filter(Boolean).join(' & ') || complaint.address}</h3><p className="mt-1 text-sm text-muted-foreground">Observed {request.dateActivityObserved} · {[...request.pestsObserved, ...request.observedRodentActivity].join(', ') || 'Activity not specified'}</p></div><Badge variant={request.status === 'Sent to Pestec' ? 'secondary' : 'outline'}>{request.status}</Badge></div><div className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><Detail label="ZIP / GPS" value={`${request.zipCode || '—'} · ${request.latitude != null && request.longitude != null ? `${request.latitude.toFixed(6)}, ${request.longitude.toFixed(6)}` : 'pin not set'}`} /><Detail label="Activity level" value={request.activityLevel} /><Detail label="Tree wells / catch basins" value={`${request.treeWellsWithActivity ?? '—'} / ${request.catchBasinsWithActivity ?? '—'}`} /><Detail label="Food or garbage sources" value={request.foodAndGarbageSources} /><Detail label="Harborage" value={request.harborageSitesObserved} /></div>{(request.status !== 'Sent to Pestec' || request.needsResend) && (isSupervisor || request.requestedBy === userId) && <Button variant="outline" className="mt-4" onClick={() => void resend(request.id)}><Send className="mr-2 h-4 w-4" />{request.needsResend ? 'Resend to Pestec' : 'Send to Pestec'}</Button>}</article>) : <div className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No baiting requests are linked to this complaint.</div>}</section>
    {editingComplaint && <ComplaintEditor complaint={complaint} onClose={() => setEditingComplaint(false)} onSave={saveCore} />}
    {editingArea && <ActivityAreaEditor area={editingArea} onClose={() => setEditingArea(null)} onSave={saveArea} />}
    {editingNote && <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-labelledby="edit-note-heading" className="w-full max-w-lg space-y-4 rounded-xl bg-card p-5 shadow-xl"><h2 id="edit-note-heading" className="text-lg font-semibold">Edit note</h2><Textarea rows={5} value={editText} onChange={event => setEditText(event.target.value)} /><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditingNote(null)}><X className="mr-2 h-4 w-4" />Cancel</Button><Button onClick={() => void editNote()} disabled={!editText.trim()}><Check className="mr-2 h-4 w-4" />Save note</Button></div></section></div>}
  </div>;
}
function Detail({ label, value }: { label: string; value: string | number | null | undefined }) { return <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-medium">{value || '—'}</p></div>; }

function ActivityAreaEditor({ area, onClose, onSave }: { area: ActivityView; onClose: () => void; onSave: (values: AreaEdit) => Promise<void> }) {
  const [location, setLocation] = useState(area.location);
  const [crossStreet, setCrossStreet] = useState(area.crossStreet);
  const [dateObserved, setDateObserved] = useState(area.dateObserved);
  const [details, setDetails] = useState(area.details);
  const [signs, setSigns] = useState(area.signsObserved);
  const [activityLevel, setActivityLevel] = useState(area.activityLevel);
  const [zipCode, setZipCode] = useState(area.zipCode);
  const [saving, setSaving] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!location.trim() || !dateObserved) { toast.error('Enter the location and observation date.'); return; }
    setSaving(true);
    try { await onSave({ id: area.id, location, crossStreet, dateObserved, details, signsObserved: signs, activityLevel, zipCode }); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update the activity area.'); }
    finally { setSaving(false); }
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-labelledby="activity-edit-title" className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl bg-card p-5 shadow-xl"><h2 id="activity-edit-title" className="text-lg font-semibold">Edit activity area</h2><form onSubmit={submit} className="space-y-4"><div className="space-y-1.5"><label className="text-sm font-medium">Location</label><Input value={location} onChange={event => setLocation(event.target.value)} required /></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><label className="text-sm font-medium">Cross street</label><Input value={crossStreet} onChange={event => setCrossStreet(event.target.value)} /></div><div className="space-y-1.5"><label className="text-sm font-medium">ZIP code</label><Input value={zipCode} onChange={event => setZipCode(event.target.value)} /></div><div className="space-y-1.5"><label className="text-sm font-medium">Date observed</label><DatePicker value={toDate(dateObserved)} onChange={date => setDateObserved(dateValue(date))} /></div><div className="space-y-1.5"><label className="text-sm font-medium">Activity level</label><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={activityLevel} onChange={event => setActivityLevel(event.target.value)}><option value="">Not assessed</option><option>Low</option><option>Moderate</option><option>High</option></select></div></div><fieldset className="space-y-2"><legend className="text-sm font-medium">Signs observed</legend><div className="grid gap-2 sm:grid-cols-2">{['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'].map(sign => <label key={sign} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"><Checkbox checked={signs.includes(sign)} onCheckedChange={checked => setSigns(current => checked === true ? [...current, sign] : current.filter(value => value !== sign))} />{sign}</label>)}</div></fieldset><div className="space-y-1.5"><label className="text-sm font-medium">Details</label><Textarea rows={4} value={details} onChange={event => setDetails(event.target.value)} /></div><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save area'}</Button></div></form></section></div>;
}
