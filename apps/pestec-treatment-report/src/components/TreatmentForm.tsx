import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CalendarClock, CalendarDays, CheckCircle2, Loader2, MapPin, Plus, Send } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { emptyLocation, MAX_LOCATIONS, MAX_PHOTOS_PER_VISIT, RESPONSE_TARGET_DAYS, VISIT_TYPES, sfToday, structureKey, structureLabel, structuresAddedSince, structuresToTreat, submissionSchema, type LinkParams, type StructureToTreat } from '../lib/pestec-form';
import { formatDay } from '../lib/dates';
import { errorMap, newFormLocation, newKey, toSubmission, type FormLocation, type FormState } from '../lib/form-state';
import { submitPestecVisit } from '../lib/pestec.functions';
import { ChoiceChips, Field } from './controls';
import { LocationCard } from './LocationCard';
import { PhotoPicker } from './PhotoPicker';

export type PublicRequest = {
  requestNumber: string; location: string; crossStreet: string; zipCode: string;
  latitude: number | null; longitude: number | null; dateObserved: string;
  activityObserved: string[]; activityLevel: string; sentOn: string; dueBy: string; acknowledged: boolean;
  locationId: string; nearbyAddresses: string[];
  /** Set when DPH asks Pestec to search a small area. */
  areaInstruction: string;
  spots: Array<{ date: string; time: string; activity: string; severity: string; treat: string; exactSpot: string; sentBefore: boolean; latitude: number | null; longitude: number | null; address: string }>;
};
type PriorVisit = { visitType: string; dateResponded: string; locations: number };

const draftKey = (requestId: string, version: number) => `pestec-draft:${requestId}:${version}`;

const cardFor = (item: StructureToTreat) => newFormLocation({
  ...item,
  latitude: item.latitude === null ? '' : String(item.latitude),
  longitude: item.longitude === null ? '' : String(item.longitude),
});

function initialState(request: PublicRequest): FormState {
  const today = sfToday();
  const structures = structuresToTreat(request.spots);
  return {
    visit: { visitType: null, dateResponded: today, pestecTechnician: '', overallNotes: '', photos: [] },
    locations: structures.length ? structures.map(cardFor) : [newFormLocation({
      location: [request.location, request.crossStreet].filter(Boolean).join(' & ') || '',
      latitude: request.latitude !== null ? String(request.latitude) : '',
      longitude: request.longitude !== null ? String(request.longitude) : '',
    })],
  };
}

export function TreatmentForm({ link, request, baitProducts, visits, allVisits }: { link: LinkParams; request: PublicRequest; baitProducts: string[]; visits: PriorVisit[]; allVisits?: any[] }) {
  const [state, setState] = useState<FormState>(() => initialState(request));
  const untouched = useRef(state);
  const [submissionKey, setSubmissionKey] = useState(newKey);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState('');
  const [done, setDone] = useState<{ requestNumber: string; mosquitoAlert: boolean } | null>(null);
  const [restored, setRestored] = useState(false);
  const [updateVisitId, setUpdateVisitId] = useState<string | undefined>();
  const key = draftKey(link.requestId, link.v);

  // Keep a draft on the phone, so a dropped signal in the field doesn't lose answers.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved) {
        const draft = JSON.parse(saved) as { state: FormState; submissionKey: string; seen?: string[] };
        if (draft.state?.visit && Array.isArray(draft.state.locations) && draft.state.locations.length) {
          // DPH may have added places to treat since this draft was saved.
          const added = structuresAddedSince(draft.seen ?? [], structuresToTreat(request.spots)).map(cardFor);
          setState({ ...draft.state, locations: [...draft.state.locations, ...added].slice(0, MAX_LOCATIONS) });
          if (draft.submissionKey) setSubmissionKey(draft.submissionKey);
          toast.info(added.length ? 'Restored your unsent answers and added the new places DPH asked for.' : 'Restored your unsent answers on this phone.');
        }
      }
    } catch { /* a broken draft is ignored */ }
    setRestored(true);
  }, [key]);
  useEffect(() => {
    // An unanswered form isn't a draft. Keeping it would hide places DPH adds later.
    if (!restored || done || state === untouched.current) return;
    try { window.localStorage.setItem(key, JSON.stringify({ state, submissionKey, seen: structuresToTreat(request.spots).map(structureKey) })); } catch { /* storage full or blocked */ }
  }, [state, submissionKey, restored, done, key, request.spots]);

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
    mutationFn: (submission: ReturnType<typeof toSubmission>) => submitPestecVisit({ data: { link, submissionKey, website: honeypot, submission, updateVisitId } }),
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
    if (request.sentOn && state.visit.dateResponded < request.sentOn) map['visit.dateResponded'] = `DPH sent this request on ${formatDay(request.sentOn)}.`;
    setErrors(map);
    if (Object.keys(map).length) {
      toast.error('Some answers need a fix. They are marked in red.');
      requestAnimationFrame(() => document.querySelector('[role="alert"]')?.closest('div')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    submit.mutate(submission);
  };

  const startAnother = () => {
    untouched.current = initialState(request);
    setState(untouched.current);
    setSubmissionKey(newKey());
    setUpdateVisitId(undefined);
    setErrors({});
    setDone(null);
  };

  const editVisit = (visit: any) => {
    setUpdateVisitId(visit.id);
    setSubmissionKey(visit.id); // Re-use ID as base key for updates to keep rows matched
    setState({
      visit: {
        visitType: visit.visitType,
        dateResponded: visit.dateResponded,
        pestecTechnician: visit.pestecTechnician,
        overallNotes: visit.overallNotes,
        photos: visit.photos,
      },
      locations: visit.locations.map((loc: any) => ({
        ...emptyLocation(),
        key: newKey(),
        structureType: loc.structureType,
        location: loc.location,
        structureId: loc.structureId,
        latitude: loc.latitude !== null ? String(loc.latitude) : '',
        longitude: loc.longitude !== null ? String(loc.longitude) : '',
        treated: loc.treated,
        baitProduct: loc.baitProduct?.startsWith('Other: ') ? 'Other' : (loc.baitProduct || ''),
        baitProductOther: loc.baitProduct?.startsWith('Other: ') ? loc.baitProduct.replace('Other: ', '') : '',
        baitPlaced: loc.baitPlaced !== null ? String(loc.baitPlaced) : '',
        baitConsumed: loc.baitConsumed !== null ? String(loc.baitConsumed) : '',
        baitUnit: loc.baitUnit || null,
        baitEaten: loc.baitEaten || null,
        evidence: loc.evidence || [],
        obstructed: loc.obstructed,
        obstructionTypes: loc.obstructionTypes || [],
        obstructionNotes: loc.obstructionNotes || '',
        missingHardware: loc.missingHardware || [],
        hardwareReplaced: loc.hardwareReplaced,
        standingWater: loc.standingWater || null,
        mosquitoesSeen: loc.mosquitoesSeen || null,
        mosquitoLevel: loc.mosquitoLevel || null,
        showMosquito: Boolean(loc.mosquitoesSeen && loc.mosquitoesSeen !== 'None'),
        photos: loc.photos || [],
        notes: loc.notes || '',
      })),
    });
    setErrors({});
    setDone(null);
    window.scrollTo({ top: 0 });
  };

  const header = useMemo(() => <RequestHeader request={request} visits={visits} allVisits={allVisits} onEditVisit={editVisit} />, [request, visits, allVisits]);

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
          <Field label="Date baited" htmlFor="dateResponded" hint="The day you were there. If you didn't bait, the day you checked it." error={errors['visit.dateResponded']}>
            <Input id="dateResponded" type="date" className="h-11 text-base sm:max-w-xs sm:text-sm" value={state.visit.dateResponded} min={formatDay(request.sentOn) || undefined} max={sfToday()} onChange={event => setVisit({ dateResponded: event.target.value })} />
          </Field>
          <Field label="Your name" htmlFor="pestecTechnician" error={errors['visit.pestecTechnician']}>
            <Input id="pestecTechnician" autoComplete="name" className="h-11 text-base sm:text-sm" value={state.visit.pestecTechnician} maxLength={120} onChange={event => setVisit({ pestecTechnician: event.target.value })} />
          </Field>
        </div>
      </section>

      <div className="space-y-1">
        <h2 className="px-1 text-base font-bold">Tree well burrows, catch basins and PG&amp;E vaults</h2>
        <p className="px-1 text-sm text-muted-foreground">One card for each place you treated or checked{request.locationId ? ` at location ${request.locationId}` : ''}. Remove any you didn’t visit.</p>
        {request.areaInstruction && <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-sm font-medium">{request.areaInstruction}</p>}
      </div>
      {errors.locations && <p role="alert" className="px-1 text-sm font-medium text-destructive">{errors.locations}</p>}
      {state.locations.map((row, index) => (
        <LocationCard key={row.key} index={index} value={row} baitProducts={baitProducts} errors={errors} photosRemaining={photosRemaining}
          onChange={patch => setLocation(index, patch)} onRemove={state.locations.length > 1 ? () => removeLocation(index) : undefined} />
      ))}
      {state.locations.length < MAX_LOCATIONS && (
        <Button type="button" variant="outline" className="h-12 w-full border-dashed" onClick={addLocation}><Plus className="mr-2 h-4 w-4" />Add another burrow, catch basin or PG&amp;E vault</Button>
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

function byDate(spots: PublicRequest['spots']) {
  const dates = new Map<string, PublicRequest['spots']>();
  for (const spot of spots) dates.set(spot.date, [...(dates.get(spot.date) ?? []), spot]);
  return [...dates.entries()];
}

function RequestHeader({ request, visits, allVisits, onEditVisit }: { request: PublicRequest; visits: PriorVisit[]; allVisits?: any[]; onEditVisit?: (visit: any) => void }) {
  const mapUrl = request.latitude !== null && request.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${request.latitude},${request.longitude}` : '';
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <p className="font-mono text-xs font-semibold tracking-wide text-primary">{request.requestNumber}{request.locationId ? ` · Location ${request.locationId}` : ''}</p>
      <h1 className="mt-1 break-words text-xl font-bold tracking-tight">{request.location || 'Baiting request'}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{[request.crossStreet, request.zipCode].filter(Boolean).join(' · ')}</p>
      {request.nearbyAddresses.length > 0 && <p className="mt-1 text-sm"><span className="text-muted-foreground">Nearby addresses: </span>{request.nearbyAddresses.join('; ')}</p>}
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Activity observed</dt><dd className="mt-0.5 font-medium">{request.activityObserved.join(', ') || '—'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Overall level</dt><dd className="mt-0.5 font-medium">{request.activityLevel || '—'}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />Observed</dt><dd className="mt-0.5 font-medium">{formatDay(request.dateObserved) || '—'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Sent to Pestec</dt><dd className="mt-0.5 font-medium">{formatDay(request.sentOn) || '—'}</dd></div>
      </dl>
      {request.spots.length > 0 && (
        <div className="mt-4 text-sm">
          <h2 className="text-xs text-muted-foreground">Activity at this location ({request.spots.length})</h2>
          <div className="mt-1 overflow-x-auto rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="region" aria-label="Activity at this location" tabIndex={0}>
            <table className="block w-full text-left md:table">
              <thead className="hidden border-b bg-muted text-xs text-muted-foreground md:table-header-group">
                <tr>{['Time', 'Activity', 'Severity', 'Treat', 'Address'].map(heading => <th key={heading} scope="col" className="px-3 py-2 font-medium">{heading}</th>)}</tr>
              </thead>
              {byDate(request.spots).map(([date, spots]) => <tbody key={date} className="block divide-y border-b last:border-b-0 md:table-row-group">
                <tr className="block md:table-row"><th scope="rowgroup" colSpan={5} className="block bg-muted/50 md:table-cell px-3 py-2 text-xs font-semibold">Visited {formatDay(date) || 'on an unknown date'}</th></tr>
                {spots.map((spot, index) => (
                  <tr key={index} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 p-3 md:table-row md:align-top">
                    <td className="whitespace-nowrap font-medium md:font-normal md:table-cell md:px-3 md:py-2">{spot.time || '—'}</td>
                    <td className="order-1 basis-full md:table-cell md:px-3 md:py-2">{spot.activity}</td>
                    <td className="ml-auto md:table-cell md:px-3 md:py-2"><span className="text-xs text-muted-foreground md:hidden">Severity </span>{spot.severity || 'Not recorded'}</td>
                    <td className="order-1 basis-full font-medium md:font-normal md:table-cell md:px-3 md:py-2"><span className="text-xs font-normal text-muted-foreground md:hidden">Treat </span>{spot.sentBefore ? 'Sent before' : spot.treat === 'None' ? 'Nothing to treat' : structureLabel(spot.treat) || '—'}</td>
                    <td className="order-2 basis-full md:table-cell md:px-3 md:py-2">
                      {spot.exactSpot && <span className="block font-medium">{spot.exactSpot}</span>}
                      {spot.address}
                      {spot.latitude !== null && spot.longitude !== null && <a href={`https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}`} target="_blank" rel="noreferrer" className="flex min-h-11 w-fit items-center whitespace-nowrap text-primary underline underline-offset-4 md:mt-1 md:min-h-0">{spot.latitude.toFixed(5)}, {spot.longitude.toFixed(5)}</a>}
                    </td>
                  </tr>
                ))}
              </tbody>)}
            </table>
          </div>
        </div>
      )}
      {request.dueBy && visits.length === 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>DPH asks for treatment within {RESPONSE_TARGET_DAYS} days: <strong className="font-semibold">by {formatDay(request.dueBy)}</strong>.</span></p>
      )}
      {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"><MapPin className="h-4 w-4" />Open DPH's pin in Google Maps</a>}
      {allVisits && allVisits.length > 0 && (
        <div className="mt-4 border-t pt-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Already reported</p>
          <ul className="mt-1.5 space-y-2">
            {allVisits.map((visit) => (
              <li key={visit.id} className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
                <div>
                  <div className="font-medium">{formatDay(visit.dateResponded)} · {visit.visitType}</div>
                  <div className="text-xs text-muted-foreground">{visit.locations.length} location{visit.locations.length === 1 ? '' : 's'}</div>
                </div>
                {onEditVisit && (
                  <Button type="button" variant="outline" size="sm" className="h-11 shrink-0 sm:h-9" onClick={() => onEditVisit(visit)}>Edit visit</Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
