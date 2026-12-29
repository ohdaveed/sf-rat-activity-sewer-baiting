import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CalendarClock, CalendarDays, Check, CheckCircle2, Copy, Loader2, MapPin, PencilLine, Plus, Send } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { MAX_LOCATIONS, MAX_PHOTOS_PER_VISIT, RESPONSE_TARGET_DAYS, VISIT_TYPES, isFirstVisit, quickDays, sfToday, structureKey, structureLabel, structuresAddedSince, structuresToTreat, submissionSchema, type LinkParams, type StructureToTreat } from '../lib/pestec-form';
import { formatDay } from '../lib/dates';
import { LevelText } from '../../../rat-complaint-reports/src/components/LevelText';
import { clearOldDrafts, draftStore, phoneStorage, technicianName } from '../lib/drafts';
import { focusFirstProblem } from '../lib/focus';
import { cardsDone, doneSummary, fixMessage, newFormLocation, newKey, progressLine, putBack, reportSummary, stateFromVisit, submissionErrors, toSubmission, type FormLocation, type FormState, type SavedVisit } from '../lib/form-state';
import { scrollBehavior } from '../../../rat-complaint-reports/src/lib/motion';
import { submitPestecVisit } from '../lib/pestec.functions';
import { formLocation } from '../../../rat-complaint-reports/src/lib/pestec-status';
import { ChoiceChips, Field } from './controls';
import { LocationCard } from './LocationCard';
import { PhotoPicker, type Photo, type PhotoStatus } from './PhotoPicker';

export type PublicRequest = {
  requestNumber: string; location: string; crossStreet: string; zipCode: string;
  latitude: number | null; longitude: number | null; dateObserved: string;
  activityObserved: string[]; activityLevel: string; sentOn: string; dueBy: string; acknowledged: boolean;
  /** The first day a visit can be dated. */
  visitsFrom: string;
  closed: boolean;
  locationId: string; nearbyAddresses: string[];
  /** Set when DPH asks Pestec to search a small area. */
  areaInstruction: string;
  /** Set on a second request, for places Pestec didn't bait the first time. */
  whatsDifferent: string;
  spots: Array<{ date: string; time: string; activity: string; severity: string; treat: string; exactSpot: string; sentBefore: boolean; latitude: number | null; longitude: number | null; address: string }>;
};
type PriorVisit = { visitType: string; dateResponded: string; locations: number };

const cardFor = (item: StructureToTreat, request: PublicRequest) => newFormLocation({
  ...item,
  location: formLocation(item, request),
  latitude: item.latitude === null ? '' : String(item.latitude),
  longitude: item.longitude === null ? '' : String(item.longitude),
});

/** `name` is the one this phone last sent a report with. */
function initialState(request: PublicRequest, name = ''): FormState {
  const structures = structuresToTreat(request.spots);
  return {
    visit: { visitType: null, dateResponded: '', pestecTechnician: name, overallNotes: '', photos: [] },
    locations: structures.length ? structures.map(item => cardFor(item, request)) : [newFormLocation({
      location: [request.location, request.crossStreet].filter(Boolean).join(' & ') || '',
      latitude: request.latitude !== null ? String(request.latitude) : '',
      longitude: request.longitude !== null ? String(request.longitude) : '',
    })],
  };
}

/** The answers as DPH would store them, to compare two versions. */
const answersOf = (state: FormState) => {
  const checked = submissionSchema.safeParse(toSubmission(state));
  return checked.success ? JSON.stringify(checked.data) : '';
};
/** Tall enough to tap: the stock toast button is 24px high. */
const photosAgain = (count: number) => toast.warning(`${count === 1 ? '1 photo was' : `${count} photos were`} not uploaded. Add ${count === 1 ? 'it' : 'them'} again before you send.`, { duration: 15_000 });

/** DPH already has a different version, so nothing was saved and Pestec decides. */
type Conflict = { visitId: string; visitDate: string };
type SendAs = { submissionKey: string; updateVisitId?: string; basedOn?: string };

type Props = {
  link: LinkParams; request: PublicRequest; baitProducts: string[]; visits: PriorVisit[]; allVisits: SavedVisit[];
  /** Loads what DPH has now. */
  onRefresh: () => Promise<SavedVisit[]>;
};

export function TreatmentForm({ link, request, baitProducts, visits, allVisits, onRefresh }: Props) {
  const [state, setState] = useState<FormState>(() => initialState(request));
  const untouched = useRef(state);
  const [submissionKey, setSubmissionKey] = useState(newKey);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ requestNumber: string; mosquitoAlert: boolean; summary: string } | null>(null);
  const [restored, setRestored] = useState(false);
  /** The sent visit being corrected. Null for a new report. */
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [locatingCards, setLocatingCards] = useState<string[]>([]);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  /** The name this phone last sent a report with. A new report starts with it. */
  const [rememberedName, setRememberedName] = useState('');
  const [photoStatus, setPhotoStatus] = useState<Record<string, PhotoStatus>>({});
  /** Whether the phone kept the last change. Null until there is something to keep. */
  const [kept, setKept] = useState<boolean | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const sendBar = useToastClearance();
  const thanks = useRef<HTMLHeadingElement>(null);
  /** Goes up each time the form shows a different report, so an old Undo can't put a card in the wrong one. */
  const shown = useRef(0);
  const undoToasts = useRef<Array<string | number>>([]);
  const newForm = () => {
    shown.current += 1;
    // One at a time: sonner closes only one of several messages dismissed in the same frame.
    undoToasts.current.splice(0).forEach((id, index) => setTimeout(() => toast.dismiss(id), index * 60));
    setKept(null);
  };
  /** What DPH had when the cards, or the correction, on screen were made. */
  const startedFrom = useRef<{ seen?: string[]; from?: string }>({});
  const drafts = () => draftStore(phoneStorage(), link.requestId, link.v, link.exp * 1000);
  const latest = useRef(state);
  latest.current = state;
  const cardDone = useMemo(() => cardsDone(state), [state]);

  const uploading = Object.values(photoStatus).reduce((sum, item) => sum + item.uploading, 0);
  const failedPhotos = Object.values(photoStatus).reduce((sum, item) => sum + item.failed, 0);
  const waitingPhotos = uploading + failedPhotos;

  /** Shows a new report, with any unsent answers for one. */
  const showReport = () => {
    const wanted = structuresToTreat(request.spots);
    let draft = drafts().report();
    // The last report can reach DPH without its reply reaching this phone. Its answers must not become the next visit.
    const alreadySent = draft && allVisits.find(visit => visit.submissionKey === draft?.submissionKey);
    if (draft && alreadySent && answersOf(draft.state) !== '' && answersOf(draft.state) === answersOf(stateFromVisit(alreadySent))) {
      drafts().clearReport();
      draft = undefined;
      toast.info(`DPH has your report for ${formatDay(alreadySent.dateResponded)}. This is a new form.`);
    }
    // DPH may have added places to treat since this draft was saved.
    const added = draft ? structuresAddedSince(draft.seen ?? [], wanted).map(item => cardFor(item, request)) : [];
    // Read here and not when the page is first drawn: the phone's storage isn't there yet.
    const lastName = technicianName(phoneStorage()).get();
    const blank = initialState(request, lastName);
    newForm();
    setRememberedName(lastName);
    untouched.current = blank;
    startedFrom.current = { seen: wanted.map(structureKey) };
    setState(draft ? { ...draft.state, locations: [...draft.state.locations, ...added].slice(0, MAX_LOCATIONS) } : blank);
    setSubmissionKey(draft?.submissionKey || newKey());
    setEditing(null);
    setErrors({});
    setConflict(null);
    if (draft?.waitingPhotos) photosAgain(draft.waitingPhotos);
    if (draft) toast.info(added.length ? 'Restored your unsent answers and added the new locations DPH asked for.' : 'Restored your unsent answers on this phone.');
  };

  /** Shows a sent visit to correct, with any unsent changes to it. */
  const showVisit = (visit: SavedVisit) => {
    const original = stateFromVisit(visit);
    const from = visit.lastEditedAt;
    const draft = drafts().edit(visit.id);
    newForm();
    untouched.current = original;
    // Kept until this correction is sent, so the warning below comes back after a reload.
    startedFrom.current = { from: draft ? draft.from : from };
    setState(draft?.state ?? original);
    setSubmissionKey(visit.id);
    setEditing({ id: visit.id, label: `${formatDay(visit.dateResponded)} · ${visit.visitType}` });
    setErrors({});
    setConflict(null);
    if (draft?.waitingPhotos) photosAgain(draft.waitingPhotos);
    if (draft && draft.from !== from) toast.warning('This visit was changed after you started your correction. Check every answer before you send.', { duration: 10_000 });
    else if (draft) toast.info('Restored your unsent changes to this visit.');
  };

  // Keep drafts on the phone, so a dropped signal or a reload in the field doesn't lose answers.
  useEffect(() => {
    const open = drafts().openEdit();
    const visit = allVisits.find(item => item.id === open);
    if (visit && drafts().edit(visit.id)) showVisit(visit);
    else showReport();
    // After the draft on screen is read: it is saved again with this link's own end date.
    clearOldDrafts(phoneStorage());
    setRestored(true);
    // Only when the link changes: a refresh must not replace what is being typed.
  }, [link.requestId, link.v]);
  useEffect(() => {
    // An unanswered form isn't a draft. Keeping it would hide places DPH adds later.
    if (!restored || done || (state === untouched.current && !waitingPhotos)) return;
    const draft = { state, submissionKey, waitingPhotos, ...startedFrom.current };
    setKept(editing ? drafts().saveEdit(editing.id, draft) : drafts().saveReport(draft));
  }, [state, submissionKey, restored, done, editing, waitingPhotos]);
  // The page top changes to the thank-you message, which a screen reader would otherwise not read out.
  useEffect(() => { if (done) thanks.current?.focus(); }, [done]);

  const photoCount = state.visit.photos.length + state.locations.reduce((sum, row) => sum + (row.photos?.length ?? 0), 0);
  const photosRemaining = MAX_PHOTOS_PER_VISIT - photoCount - uploading - failedPhotos;
  const repeatInitial = !editing && state.visit.visitType === 'Initial baiting' && visits.some(visit => visit.visitType === 'Initial baiting');

  const setVisit = (patch: Partial<FormState['visit']>) => setState(current => ({ ...current, visit: { ...current.visit, ...patch } }));
  // By card and never by position: a phone's location or an upload can arrive after cards were added or removed.
  const setLocation = (cardKey: string, patch: Partial<FormLocation>) => setState(current => ({ ...current, locations: current.locations.map(row => (row.key === cardKey ? { ...row, ...patch } : row)) }));
  const addPhoto = (cardKey: string | null, photo: Photo) => setState(current => (cardKey === null
    ? { ...current, visit: { ...current.visit, photos: [...current.visit.photos, photo] } }
    : { ...current, locations: current.locations.map(row => (row.key === cardKey ? { ...row, photos: [...row.photos, photo] } : row)) }));
  const notePhotos = (picker: string, status: PhotoStatus | null) => setPhotoStatus(({ [picker]: _old, ...others }) => (status ? { ...others, [picker]: status } : others));
  const addLocation = () => setState(current => {
    const last = current.locations.at(-1);
    const first = current.locations[0];
    return {
      ...current,
      locations: [...current.locations, newFormLocation({
        structureType: last?.structureType ?? null,
        baitProduct: last?.baitProduct ?? '',
        baitProductOther: last?.baitProductOther ?? '',
        baitUnit: last?.baitUnit ?? null,
        latitude: first?.latitude ?? '',
        longitude: first?.longitude ?? '',
      })],
    };
  });
  /** Takes a card off at once, with ten seconds to change your mind. Asking first would slow down every removal. */
  const removeLocation = (card: FormLocation, index: number) => {
    const from = shown.current;
    const waiting = photoStatus[card.key];
    setState(current => ({ ...current, locations: current.locations.filter(row => row.key !== card.key) }));
    const id = toast(`Card ${index + 1} removed.`, {
      duration: 10_000,
      action: {
        label: 'Undo',
        onClick: () => {
          if (from !== shown.current) return;
          if (latest.current.locations.length >= MAX_LOCATIONS) { toast.error(`Could not put it back. A report holds up to ${MAX_LOCATIONS} locations.`); return; }
          setState(current => {
            const locations = putBack(current.locations, card, index, MAX_LOCATIONS);
            return locations === current.locations ? current : { ...current, locations };
          });
          // Photos still uploading when the card went can't come back with it.
          if (waiting && waiting.uploading + waiting.failed > 0) photosAgain(waiting.uploading + waiting.failed);
        },
      },
    });
    undoToasts.current.push(id);
  };

  const submit = useMutation({
    mutationFn: (sent: SendAs & { submission: ReturnType<typeof toSubmission> }) => submitPestecVisit({ data: { link, ...sent } }),
    // With no signal, fail now and say so. Waiting would leave the form locked.
    networkMode: 'always',
    onSuccess: (result, sent) => {
      if (result.status === 'conflict') {
        setConflict({ visitId: result.visitId, visitDate: result.visitDate });
        requestAnimationFrame(() => document.getElementById('send-conflict')?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' }));
        return;
      }
      newForm();
      if (editing) drafts().clearEdit(editing.id);
      else {
        drafts().clearReport();
        // Only from a new report: a correction may be to a visit someone else made.
        technicianName(phoneStorage()).save(state.visit.pestecTechnician, link.exp * 1000);
      }
      setDone({ ...result, summary: doneSummary(sent.submission.locations) });
      // "Already reported" should list what was just sent. Opening a visit loads it again anyway.
      void onRefresh().catch(() => {});
      window.scrollTo({ top: 0 });
    },
    // A dropped connection arrives as a TypeError with a browser message that helps nobody.
    onError: error => toast.error((!(error instanceof TypeError) && error.message) || 'Could not send the report. Your answers are saved on this phone; try again.'),
  });

  const locked = submit.isPending || opening !== null;
  const days = quickDays(request.visitsFrom);
  const send = (as: SendAs) => {
    if (locked) return;
    if (locatingCards.length) { toast.warning('Wait for your location, then send.'); return; }
    if (uploading) { toast.warning('Wait for your photos to finish uploading, then send.'); return; }
    if (failedPhotos) {
      toast.error(`${failedPhotos === 1 ? 'A photo' : `${failedPhotos} photos`} didn’t upload. Tap Try again or remove ${failedPhotos === 1 ? 'it' : 'them'}, then send.`);
      document.querySelector('[data-photo-failed]')?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
      return;
    }
    const submission = toSubmission(state);
    const map = submissionErrors(submission);
    if (!state.visit.visitType) map['visit.visitType'] = 'Pick the visit type.';
    if (state.visit.dateResponded > sfToday()) map['visit.dateResponded'] = 'This date is in the future.';
    if (request.visitsFrom && state.visit.dateResponded && state.visit.dateResponded < request.visitsFrom) map['visit.dateResponded'] = `DPH made this request on ${formatDay(request.visitsFrom)}. Pick that day or later.`;
    setErrors(map);
    if (Object.keys(map).length) {
      toast.error(fixMessage(Object.keys(map).length));
      // Focus goes to the first one, so nobody has to hunt for it and a screen reader lands there too.
      requestAnimationFrame(() => focusFirstProblem(form.current ?? document));
      return;
    }
    setConflict(null);
    submit.mutate({ ...as, submission });
  };
  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    send(editing ? { submissionKey, updateVisitId: editing.id, basedOn: startedFrom.current.from } : { submissionKey });
  };
  const sendAsNewVisit = () => {
    const key = newKey();
    setSubmissionKey(key);
    send({ submissionKey: key });
  };
  const openSavedVersion = () => {
    if (!editing || !window.confirm('Discard your changes to this visit?')) return;
    drafts().clearEdit(editing.id);
    void editVisit(editing.id);
  };

  const copySummary = async () => {
    try { await navigator.clipboard.writeText(reportSummary(state, request)); toast.success('Summary copied.'); }
    catch { toast.error('Could not copy the summary.'); }
  };

  const startAnother = () => { showReport(); setDone(null); };

  const editVisit = async (id: string) => {
    if (locatingCards.length) { toast.warning('Wait for your location first.'); return; }
    if (uploading || failedPhotos) { toast.warning('Finish or remove the photos that haven’t uploaded first.'); return; }
    setOpening(id);
    try {
      // Always correct the version DPH has now, so an old copy can't undo an earlier correction.
      const visit = (await onRefresh()).find(item => item.id === id);
      if (!visit) { toast.error('DPH no longer has this visit. Reload the page.'); return; }
      drafts().closeEdit();
      showVisit(visit);
      requestAnimationFrame(() => document.getElementById('editing-visit')?.scrollIntoView({ block: 'start' }));
    } catch {
      toast.error('Could not load this visit. Check your signal and try again.');
    } finally {
      setOpening(null);
    }
  };

  const stopEditing = () => {
    if (!editing) return;
    if ((state !== untouched.current || uploading || failedPhotos) && !window.confirm('Discard your changes to this visit?')) return;
    drafts().clearEdit(editing.id);
    showReport();
    window.scrollTo({ top: 0 });
  };

  if (done) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card asChild className="p-6 text-center">
          <section>
            <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
          <h1 ref={thanks} tabIndex={-1} className="mt-3 text-xl font-bold focus:outline-none">Thanks, DPH has your report</h1>
          <p className="mt-2 text-sm font-semibold">{done.summary}</p>
          <p className="mt-1 text-sm text-muted-foreground">Saved for {done.requestNumber}. Use this same link for the next visit on this request.</p>
          {done.mosquitoAlert && <p className="mt-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">Your mosquito report was sent to DPH.</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button className="h-11" variant="outline" onClick={() => void copySummary()}><Copy className="mr-2 h-4 w-4" />Copy summary</Button>
            <Button className="h-11" variant="outline" onClick={startAnother}>Report another visit</Button>
          </div>
          </section>
        </Card>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="space-y-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
      {/* On a computer the request stays beside the questions, and scrolls by itself when it is taller than the window. */}
      <div className="lg:sticky lg:top-6 lg:col-span-5 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
      <RequestHeader request={request} visits={visits} allVisits={allVisits} editingId={editing?.id} opening={opening} busy={submit.isPending} onEditVisit={id => void editVisit(id)} />
      </div>
      <div className="space-y-5 lg:col-span-7">
      {editing && (
        <section id="editing-visit" role="status" className="flex scroll-mt-4 flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <p className="flex min-w-0 items-start gap-2 text-sm"><PencilLine className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span><strong className="font-semibold">Editing {editing.label}.</strong> Sending replaces that report.</span></p>
          <Button type="button" variant="outline" className="h-11" disabled={locked} onClick={stopEditing}>Stop editing</Button>
        </section>
      )}
      {/* Locked while sending or opening a visit, so a change made then can't be lost. */}
      <fieldset disabled={locked} className="contents">
      <div className="space-y-5">
      <Card asChild className="p-4 sm:p-6">
      <section>
        <h2 className="mb-4 text-base font-bold">This visit</h2>
        <div className="space-y-5">
          <Field label="Visit type" error={errors['visit.visitType']}>
            <ChoiceChips name="Visit type" options={VISIT_TYPES} value={state.visit.visitType} onChange={visitType => setVisit({ visitType })} />
            {repeatInitial && <p className="flex items-start gap-1.5 text-xs text-accent-foreground"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />An initial baiting visit is already on file for this request. Pick Pulse baiting if this is a follow-up.</p>}
          </Field>
          <Field label="Date baited" htmlFor="dateResponded" hint="The day you were there. If you didn't bait, the day you checked it." error={errors['visit.dateResponded']}>
            <div className="sm:max-w-xs"><ChoiceChips name="Date baited" options={Object.keys(days)} value={Object.keys(days).find(day => days[day] === state.visit.dateResponded)} onChange={day => setVisit({ dateResponded: days[day]! })} /></div>
            <Input id="dateResponded" type="date" className="h-11 text-base sm:max-w-xs sm:text-sm" value={state.visit.dateResponded} min={request.visitsFrom || undefined} max={sfToday()} onChange={event => setVisit({ dateResponded: event.target.value })} />
          </Field>
          <Field label="Your name" htmlFor="pestecTechnician" hint={!editing && rememberedName && state.visit.pestecTechnician === rememberedName ? 'From your last report on this phone. Change it if that isn’t you.' : undefined} error={errors['visit.pestecTechnician']}>
            <Input id="pestecTechnician" autoComplete="name" className="h-11 text-base sm:text-sm" value={state.visit.pestecTechnician} maxLength={120} onChange={event => setVisit({ pestecTechnician: event.target.value })} />
          </Field>
        </div>
      </section>
      </Card>

      <div className="space-y-1">
        <h2 className="px-1 text-base font-bold">Tree well burrows, catch basins and PG&amp;E vaults</h2>
        <p className="px-1 text-sm text-muted-foreground">One card for each location you treated or checked{request.locationId ? ` under Location ID ${request.locationId}` : ''}. Remove any you didn’t visit.</p>
        {request.whatsDifferent && <p className="break-words rounded-lg bg-muted/60 px-3 py-2.5 text-sm"><strong className="font-semibold">Second request.</strong> What’s different this time: {request.whatsDifferent}</p>}
        {request.areaInstruction && <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-sm font-medium">{request.areaInstruction}</p>}
      </div>
      {errors.locations && <p role="alert" className="px-1 text-sm font-medium text-destructive">{errors.locations}</p>}
      {state.locations.map((row, index) => (
        <LocationCard key={row.key} index={index} value={row} firstVisit={isFirstVisit(state.visit.visitType)} done={cardDone[index] ?? false} baitProducts={baitProducts} errors={errors} photosRemaining={photosRemaining} onAddPhoto={photo => addPhoto(row.key, photo)} onPhotoStatus={status => notePhotos(row.key, status)}
          onLocating={on => setLocatingCards(current => [...current.filter(key => key !== row.key), ...(on ? [row.key] : [])])} onChange={patch => setLocation(row.key, patch)} onRemove={state.locations.length > 1 ? () => removeLocation(row, index) : undefined} />
      ))}
      {state.locations.length < MAX_LOCATIONS && (
        <Button type="button" variant="outline" className="h-auto min-h-12 w-full whitespace-normal border-dashed" onClick={addLocation}><Plus className="mr-2 h-4 w-4 shrink-0" />Add another burrow, catch basin or PG&amp;E vault</Button>
      )}

      <Card asChild className="p-4 sm:p-6">
      <section>
        <div className="space-y-5">
          <Field label="Notes about this visit (optional)" htmlFor="overallNotes" hint="This is a public record. Do not include residents' names or contact details." error={errors['visit.overallNotes']} count={{ current: (state.visit.overallNotes ?? '').length, max: 2000 }}>
            <Textarea id="overallNotes" rows={3} className="text-base sm:text-sm" value={state.visit.overallNotes ?? ''} maxLength={2000} onChange={event => setVisit({ overallNotes: event.target.value })} />
          </Field>
          <Field label="Visit photos (optional)" hint={`Up to ${MAX_PHOTOS_PER_VISIT} photos per visit, 10 MB each. Photos are public records: keep people, faces and license plates out of frame.`} error={errors['visit.photos']}>
            <PhotoPicker key={editing?.id ?? 'report'} photos={state.visit.photos} remaining={photosRemaining} onAdd={photo => addPhoto(null, photo)} onRemove={at => setVisit({ photos: state.visit.photos.filter((_, i) => i !== at) })} onStatus={status => notePhotos('visit', status)} />
          </Field>
        </div>
      </section>
      </Card>

      {conflict && (
        <section id="send-conflict" role="alert" className="space-y-3 rounded-2xl border border-accent bg-accent p-4 text-sm text-accent-foreground">
          <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{editing
            ? <><strong className="font-semibold">Not sent. Someone changed this visit after you opened it.</strong> Sending your version replaces their changes.</>
            : <><strong className="font-semibold">Not sent. DPH already has a report from this form, for {formatDay(conflict.visitDate)}.</strong> Is this a change to that report, or another visit?</>}</span></p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="h-11 text-foreground" onClick={() => send({ submissionKey, updateVisitId: conflict.visitId })}>{editing ? 'Send my version' : 'Change that report'}</Button>
            {editing
              ? <Button type="button" variant="outline" className="h-11 text-foreground" onClick={openSavedVersion}>Open their version</Button>
              : <Button type="button" variant="outline" className="h-11 text-foreground" onClick={sendAsNewVisit}>Send as another visit</Button>}
          </div>
        </section>
      )}
      </div>
      </fieldset>

      <div ref={sendBar} className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t bg-background px-4 py-2.5 pb-[calc(0.625rem_+_env(safe-area-inset-bottom,0px))] sm:static sm:block sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <p className="flex min-w-0 flex-col text-xs font-semibold sm:mb-2 sm:flex-row sm:justify-center sm:gap-x-2">
          <span className="text-sm sm:text-xs">{progressLine(cardDone)}</span>
          {kept !== null && (kept
            ? <span className="inline-flex items-center gap-1 text-success"><Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true" />Saved on this phone</span>
            : <span className="text-destructive">Not saved. Keep this page open.</span>)}
        </p>
        <Button type="submit" className="h-11 shrink-0 text-base sm:h-12 sm:w-full" disabled={locked || uploading > 0}>
          {submit.isPending || uploading > 0 ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Send className="mr-2 h-5 w-5" />}
          {submit.isPending ? 'Sending…' : uploading > 0 ? 'Uploading…' : editing ? 'Send changes' : 'Send report'}
        </Button>
      </div>
      </div>
    </form>
  );
}

function RequestHeader({ request, visits, allVisits, editingId, opening, busy, onEditVisit }: { request: PublicRequest; visits: PriorVisit[]; allVisits: SavedVisit[]; editingId?: string; opening: string | null; busy: boolean; onEditVisit: (visitId: string) => void }) {
  const mapUrl = request.latitude !== null && request.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${request.latitude},${request.longitude}` : '';
  return (
    <Card asChild className="p-4 sm:p-6">
    <section>
      <p className="font-mono text-xs font-semibold tracking-wide text-primary">{request.requestNumber}{request.locationId ? ` · Location ${request.locationId}` : ''}</p>
      <h1 className="mt-1 break-words text-xl font-bold tracking-tight">{request.location || 'Baiting request'}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{[request.crossStreet, request.zipCode].filter(Boolean).join(' · ')}</p>
      {request.nearbyAddresses.length > 0 && <p className="mt-1 text-sm"><span className="text-muted-foreground">Nearby addresses: </span>{request.nearbyAddresses.join('; ')}</p>}
      {request.dueBy && !request.closed && visits.length === 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>DPH asks for treatment within {RESPONSE_TARGET_DAYS} days: <strong className="font-semibold">by {formatDay(request.dueBy)}</strong>.</span></p>
      )}
      {request.closed && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-accent bg-accent px-3 py-2.5 text-sm text-accent-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><strong className="font-semibold">DPH closed this request. No treatment is needed.</strong> If you already did the work, you can still report it below.</span></p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div><dt className="text-xs text-muted-foreground">Activity observed</dt><dd className="mt-0.5 font-medium">{request.activityObserved.join(', ') || '—'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Overall level</dt><dd className="mt-0.5 font-medium">{request.activityLevel || '—'}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />Observed</dt><dd className="mt-0.5 font-medium">{formatDay(request.dateObserved) || '—'}</dd></div>
        {request.sentOn && <div><dt className="text-xs text-muted-foreground">Sent to Pestec</dt><dd className="mt-0.5 font-medium">{formatDay(request.sentOn)}</dd></div>}
      </dl>
      {request.spots.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="Activity pins">
          {request.spots.map((spot, index) => {
            const pinUrl = spot.latitude !== null && spot.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}` : '';
            return <li key={`${spot.date}-${spot.time}-${index}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/30 px-3 py-2">
              <span className="text-sm font-semibold">{[formatDay(spot.date), spot.time].filter(Boolean).join(', ') || 'Activity pin'}</span>
              {spot.severity ? <LevelText level={spot.severity} /> : <Badge tone="quiet">Severity not recorded</Badge>}
              <p className="basis-full text-sm">
                {spot.activity && <span className="block">{spot.activity}</span>}
                <span className="block"><span className="text-muted-foreground">Treat: </span><strong className="font-semibold">{spot.sentBefore ? 'Sent before' : spot.treat === 'None' ? 'Nothing to treat' : structureLabel(spot.treat) || 'Not recorded'}</strong></span>
              </p>
              {pinUrl && <a href={pinUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline underline-offset-4"><MapPin className="h-4 w-4" />{request.spots.length === 1 ? 'Open pin in Google Maps' : `Open pin ${index + 1} in Google Maps`}</a>}
            </li>;
          })}
        </ul>
      )}
      {mapUrl && !request.spots.some(spot => spot.latitude !== null && spot.longitude !== null) && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline underline-offset-4"><MapPin className="h-4 w-4" />Open overview map</a>}
      {allVisits.length > 0 && (
        <div className="mt-4 border-t pt-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Already reported</p>
          <ul className="mt-1.5 space-y-2">
            {allVisits.map((visit) => (
              <li key={visit.id} className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
                <div>
                  <div className="font-medium">{formatDay(visit.dateResponded)} · {visit.visitType}</div>
                  <div className="text-xs text-muted-foreground">{visit.locations.length} location{visit.locations.length === 1 ? '' : 's'}</div>
                </div>
                <Button type="button" variant="outline" size="sm" className="h-11 shrink-0 sm:h-9" disabled={busy || opening !== null || visit.id === editingId} onClick={() => onEditVisit(visit.id)}>
                  {opening === visit.id && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{visit.id === editingId ? 'Editing' : 'Edit visit'}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
    </Card>
  );
}
