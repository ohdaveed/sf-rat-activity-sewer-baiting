import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CalendarDays, CheckCircle2, Loader2, MapPin, Plus, Send } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { MAX_LOCATIONS, MAX_PHOTOS_PER_VISIT, VISIT_TYPES, sfToday, submissionSchema, type LinkParams } from '../lib/pestec-form';
import { errorMap, newFormLocation, newKey, toSubmission, type FormLocation, type FormState } from '../lib/form-state';
import { submitPestecVisit } from '../lib/pestec.functions';
import { ChoiceChips, Field } from './controls';
import { LocationCard } from './LocationCard';
import { PhotoPicker } from './PhotoPicker';

export type PublicRequest = {
  requestNumber: string; location: string; crossStreet: string; zipCode: string;
  latitude: number | null; longitude: number | null; dateObserved: string;
  activityObserved: string[]; activityLevel: string; sentOn: string;
};
type PriorVisit = { visitType: string; serviceDate: string; locations: number };

const draftKey = (requestId: string, version: number) => `pestec-draft:${requestId}:${version}`;

function initialState(request: PublicRequest): FormState {
  const today = sfToday();
  return {
    visit: { visitType: null, dateResponded: today, serviceDate: today, pestecTechnician: '', overallNotes: '', photos: [] },
    locations: [newFormLocation({
      location: [request.location, request.crossStreet].filter(Boolean).join(' & ') || '',
      latitude: request.latitude !== null ? String(request.latitude) : '',
      longitude: request.longitude !== null ? String(request.longitude) : '',
    })],
  };
}

export function TreatmentForm({ link, request, baitProducts, visits }: { link: LinkParams; request: PublicRequest; baitProducts: string[]; visits: PriorVisit[] }) {
  const [state, setState] = useState<FormState>(() => initialState(request));
  const [submissionKey, setSubmissionKey] = useState(newKey);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState('');
  const [done, setDone] = useState<{ requestNumber: string; mosquitoAlert: boolean } | null>(null);
  const [restored, setRestored] = useState(false);
  const key = draftKey(link.requestId, link.v);

  // Keep a draft on the phone, so a dropped signal in the field doesn't lose answers.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved) {
        const draft = JSON.parse(saved) as { state: FormState; submissionKey: string };
        if (draft.state?.visit && Array.isArray(draft.state.locations) && draft.state.locations.length) {
          setState(draft.state);
          if (draft.submissionKey) setSubmissionKey(draft.submissionKey);
          toast.info('Restored your unsent answers on this phone.');
        }
      }
    } catch { /* a broken draft is ignored */ }
    setRestored(true);
  }, [key]);
  useEffect(() => {
    if (!restored || done) return;
    try { window.localStorage.setItem(key, JSON.stringify({ state, submissionKey })); } catch { /* storage full or blocked */ }
  }, [state, submissionKey, restored, done, key]);

  const photoCount = state.visit.photos.length + state.locations.reduce((sum, row) => sum + (row.photos?.length ?? 0), 0);
  const photosRemaining = MAX_PHOTOS_PER_VISIT - photoCount;
  const repeatInitial = state.visit.visitType === 'Initial baiting' && visits.some(visit => visit.visitType === 'Initial baiting');

  const setVisit = (patch: Partial<FormState['visit']>) => setState(current => ({ ...current, visit: { ...current.visit, ...patch } }));
  const setLocation = (index: number, patch: Partial<FormLocation>) => setState(current => ({ ...current, locations: current.locations.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));
  const addLocation = () => setState(current => {
    const last = current.locations.at(-1);
    const first = current.locations[0];
    return {
      ...current,
      locations: [...current.locations, newFormLocation({
        structureType: last?.structureType ?? 'Sewer manhole',
        baitProduct: last?.baitProduct ?? '',
        baitProductOther: last?.baitProductOther ?? '',
        baitUnit: last?.baitUnit ?? null,
        latitude: first?.latitude ?? '',
        longitude: first?.longitude ?? '',
      })],
    };
  });
  const removeLocation = (index: number) => setState(current => ({ ...current, locations: current.locations.filter((_, i) => i !== index) }));

  const submit = useMutation({
    mutationFn: (submission: ReturnType<typeof toSubmission>) => submitPestecVisit({ data: { link, submissionKey, website: honeypot, submission } }),
    onSuccess: result => {
      try { window.localStorage.removeItem(key); } catch { /* ignore */ }
      setDone(result);
      window.scrollTo({ top: 0 });
    },
    onError: error => toast.error(error.message || 'Could not send the report. Your answers are saved on this phone; try again.'),
  });

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const submission = toSubmission(state);
    const checked = submissionSchema.safeParse(submission);
    const map = checked.success ? {} : errorMap(checked.error.issues);
    if (!state.visit.visitType) map['visit.visitType'] = 'Pick the visit type.';
    if (state.visit.dateResponded > sfToday()) map['visit.dateResponded'] = 'This date is in the future.';
    if (state.visit.serviceDate > sfToday()) map['visit.serviceDate'] = 'This date is in the future.';
    if (request.sentOn && state.visit.dateResponded < request.sentOn) map['visit.dateResponded'] = `DPH sent this request on ${request.sentOn}.`;
    setErrors(map);
    if (Object.keys(map).length) {
      toast.error('Some answers need a fix. They are marked in red.');
      requestAnimationFrame(() => document.querySelector('[role="alert"]')?.closest('div')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    submit.mutate(submission);
  };

  const startAnother = () => {
    setState(initialState(request));
    setSubmissionKey(newKey());
    setErrors({});
    setDone(null);
  };

  const header = useMemo(() => <RequestHeader request={request} visits={visits} />, [request, visits]);

  if (done) {
    return (
      <div className="space-y-5">
        <section className="rounded-2xl border bg-card p-6 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
          <h1 className="mt-3 text-xl font-bold">Thanks, DPH has your report</h1>
          <p className="mt-2 text-sm text-muted-foreground">Saved for {done.requestNumber}. Use this same link for the next visit on this request.</p>
          {done.mosquitoAlert && <p className="mt-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">Your mosquito report was sent to DPH.</p>}
          <Button className="mt-5 h-11" variant="outline" onClick={startAnother}>Report another visit</Button>
        </section>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {header}
      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 text-base font-bold">This visit</h2>
        <div className="space-y-5">
          <Field label="Visit type" error={errors['visit.visitType']}>
            <ChoiceChips name="Visit type" options={VISIT_TYPES} value={state.visit.visitType} onChange={visitType => setVisit({ visitType })} />
            {repeatInitial && <p className="flex items-start gap-1.5 text-xs text-accent-foreground"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />An initial baiting visit is already on file for this request. Pick Pulse baiting if this is a follow-up.</p>}
          </Field>
          <div className="grid gap-4 min-[420px]:grid-cols-2">
            <Field label="Date you responded" htmlFor="dateResponded" hint="The day you acknowledged DPH's request." error={errors['visit.dateResponded']}>
              <Input id="dateResponded" type="date" className="h-11 text-base sm:text-sm" value={state.visit.dateResponded} min={request.sentOn || undefined} max={sfToday()} onChange={event => setVisit({ dateResponded: event.target.value })} />
            </Field>
            <Field label="Service date" htmlFor="serviceDate" hint="The day you were at the sewer." error={errors['visit.serviceDate']}>
              <Input id="serviceDate" type="date" className="h-11 text-base sm:text-sm" value={state.visit.serviceDate} min={state.visit.dateResponded || undefined} max={sfToday()} onChange={event => setVisit({ serviceDate: event.target.value })} />
            </Field>
          </div>
          <Field label="Your name" htmlFor="pestecTechnician" error={errors['visit.pestecTechnician']}>
            <Input id="pestecTechnician" autoComplete="name" className="h-11 text-base sm:text-sm" value={state.visit.pestecTechnician} maxLength={120} onChange={event => setVisit({ pestecTechnician: event.target.value })} />
          </Field>
        </div>
      </section>

      <div className="space-y-1">
        <h2 className="px-1 text-base font-bold">Manholes and catch basins</h2>
        <p className="px-1 text-sm text-muted-foreground">One card for each structure you checked on this visit.</p>
      </div>
      {errors.locations && <p role="alert" className="px-1 text-sm font-medium text-destructive">{errors.locations}</p>}
      {state.locations.map((row, index) => (
        <LocationCard key={row.key} index={index} value={row} baitProducts={baitProducts} errors={errors} photosRemaining={photosRemaining}
          onChange={patch => setLocation(index, patch)} onRemove={state.locations.length > 1 ? () => removeLocation(index) : undefined} />
      ))}
      {state.locations.length < MAX_LOCATIONS && (
        <Button type="button" variant="outline" className="h-12 w-full border-dashed" onClick={addLocation}><Plus className="mr-2 h-4 w-4" />Add another location</Button>
      )}

      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="space-y-5">
          <Field label="Notes about this visit (optional)" htmlFor="overallNotes" hint="Do not include residents' names or contact details." error={errors['visit.overallNotes']}>
            <Textarea id="overallNotes" rows={3} className="text-base sm:text-sm" value={state.visit.overallNotes ?? ''} maxLength={2000} onChange={event => setVisit({ overallNotes: event.target.value })} />
          </Field>
          <Field label="Visit photos (optional)" hint={`Up to ${MAX_PHOTOS_PER_VISIT} photos per visit, 10 MB each.`} error={errors['visit.photos']}>
            <PhotoPicker photos={state.visit.photos ?? []} remaining={photosRemaining} onChange={photos => setVisit({ photos })} />
          </Field>
        </div>
      </section>

      {/* Hidden from people and screen readers; bots fill it in. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={event => setHoneypot(event.target.value)} />
      </div>

      <div className="sticky bottom-0 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" className="h-12 w-full text-base" disabled={submit.isPending}>
          {submit.isPending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Send className="mr-2 h-5 w-5" />}
          {submit.isPending ? 'Sending…' : 'Send report to DPH'}
        </Button>
      </div>
    </form>
  );
}

function RequestHeader({ request, visits }: { request: PublicRequest; visits: PriorVisit[] }) {
  const mapUrl = request.latitude !== null && request.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${request.latitude},${request.longitude}` : '';
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <p className="font-mono text-xs font-semibold tracking-wide text-primary">{request.requestNumber}</p>
      <h1 className="mt-1 break-words text-xl font-bold tracking-tight">{request.location || 'Sewer baiting request'}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{[request.crossStreet, request.zipCode].filter(Boolean).join(' · ')}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Activity observed</dt><dd className="mt-0.5 font-medium">{request.activityObserved.join(', ') || '—'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Level</dt><dd className="mt-0.5 font-medium">{request.activityLevel || '—'}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />Observed</dt><dd className="mt-0.5 font-medium">{request.dateObserved || '—'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Sent to Pestec</dt><dd className="mt-0.5 font-medium">{request.sentOn || '—'}</dd></div>
      </dl>
      {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"><MapPin className="h-4 w-4" />Open DPH's pin in Google Maps</a>}
      {visits.length > 0 && (
        <div className="mt-4 border-t pt-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Already reported</p>
          <ul className="mt-1.5 space-y-1">{visits.map((visit, index) => <li key={index}>{visit.serviceDate} · {visit.visitType} · {visit.locations} location{visit.locations === 1 ? '' : 's'}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
