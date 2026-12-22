import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ArrowLeft, Check, Crosshair, Loader2, Paperclip, Upload, X } from 'lucide-react';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { createInspectionReport } from '../lib/reports.functions';
import { lookupCrossStreet } from '../lib/location.functions';
import { buildBaitingPrefillFromArea, toggleAreaPhotoSelection } from '../lib/case-file-logic';
import type { ActivityView, ComplaintSummary } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';
import { ChoiceChips, Field, MultiChips, ToggleRow, fieldInputClass, fieldTextareaClass } from './field-controls';

const pests = ['Rats', 'Mice', 'Cockroaches', 'Other pest'] as const;
const signs = ['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'] as const;
const activityLevels = ['Low', 'Moderate', 'High'] as const;
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const wholeNumber = z.string().refine(value => value === '' || (/^\d+$/.test(value.trim()) && Number.isInteger(Number(value))), 'Enter a whole number of zero or more.');
const schema = z.object({
  dateObserved: z.string().min(1, 'Choose the inspection date.'), location: z.string().trim().min(1, 'Enter the inspection location.'),
  noActivityObserved: z.boolean(), pestsObserved: z.array(z.enum(pests)), signsObserved: z.array(z.enum(signs)),
  activityLevel: z.enum(['', ...activityLevels]), otherActivity: z.string(),
  treeWellsWithActivity: wholeNumber, catchBasinsWithActivity: wholeNumber,
  foodAndGarbageSources: z.string(),
  harborageSitesObserved: z.string(), additionalInformation: z.string(), zipCode: z.string(), crossStreet: z.string(),
  latitude: z.number().optional(), longitude: z.number().optional(), photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string() })),
}).superRefine((value, ctx) => {
  if (value.noActivityObserved) return;
  if (!value.pestsObserved.length && !value.signsObserved.length) {
    ctx.addIssue({ code: 'custom', path: ['pestsObserved'], message: 'Select an observed pest or sign, or mark no activity observed.' });
  }
  if (!value.activityLevel) ctx.addIssue({ code: 'custom', path: ['activityLevel'], message: 'Pick the activity level.' });
});

type Values = z.infer<typeof schema>;
const initial = (complaint: ComplaintSummary, prefillArea?: ActivityView): Values => {
  if (prefillArea) {
    const prefill = buildBaitingPrefillFromArea(prefillArea, complaint);
    return {
      dateObserved: localDate(),
      location: prefill.location,
      noActivityObserved: false,
      pestsObserved: [],
      signsObserved: prefill.signsObserved,
      activityLevel: prefill.activityLevel,
      otherActivity: '',
      treeWellsWithActivity: '',
      catchBasinsWithActivity: '',
      foodAndGarbageSources: '',
      harborageSitesObserved: '',
      additionalInformation: prefill.additionalInformation,
      zipCode: prefill.zipCode,
      crossStreet: prefill.crossStreet,
      latitude: prefill.latitude,
      longitude: prefill.longitude,
      photosOrMaps: prefill.selectedPhotos.map(p => ({ url: p.url, filename: p.filename || 'area-photo.jpg' })),
    };
  }
  return {
    dateObserved: localDate(), location: complaint.address, noActivityObserved: false, pestsObserved: [], signsObserved: [], activityLevel: '',
    otherActivity: '', treeWellsWithActivity: '', catchBasinsWithActivity: '', foodAndGarbageSources: '', harborageSitesObserved: '',
    additionalInformation: '', zipCode: complaint.zipCode, crossStreet: complaint.crossStreet, latitude: complaint.latitude ?? undefined,
    longitude: complaint.longitude ?? undefined, photosOrMaps: [],
  };
};

const draftKey = (complaintId: string) => `inspection-draft:${complaintId}`;
const textKeys = ['dateObserved', 'location', 'otherActivity', 'treeWellsWithActivity', 'catchBasinsWithActivity', 'foodAndGarbageSources', 'harborageSitesObserved', 'additionalInformation', 'zipCode', 'crossStreet'] as const;

/** Reads a saved draft field by field, keeping the starting value for anything missing or malformed. */
function readDraft(raw: unknown, base: Values): Values | null {
  if (!raw || typeof raw !== 'object') return null;
  const draft = raw as Record<string, unknown>;
  const next: Values = { ...base };
  for (const key of textKeys) if (typeof draft[key] === 'string') next[key] = draft[key] as string;
  if (typeof draft.noActivityObserved === 'boolean') next.noActivityObserved = draft.noActivityObserved;
  if (Array.isArray(draft.pestsObserved)) next.pestsObserved = pests.filter(item => (draft.pestsObserved as unknown[]).includes(item));
  if (Array.isArray(draft.signsObserved)) next.signsObserved = signs.filter(item => (draft.signsObserved as unknown[]).includes(item));
  if (draft.activityLevel === '' || activityLevels.includes(draft.activityLevel as typeof activityLevels[number])) next.activityLevel = draft.activityLevel as Values['activityLevel'];
  if (typeof draft.latitude === 'number' && typeof draft.longitude === 'number' && Number.isFinite(draft.latitude) && Number.isFinite(draft.longitude)) {
    next.latitude = draft.latitude; next.longitude = draft.longitude;
  }
  if (Array.isArray(draft.photosOrMaps)) {
    next.photosOrMaps = draft.photosOrMaps
      .filter((item): item is { url: string; filename: string } => !!item && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string' && typeof (item as { filename?: unknown }).filename === 'string')
      .filter(item => /^https?:\/\//.test(item.url))
      .map(item => ({ url: item.url, filename: item.filename }));
  }
  return JSON.stringify(next) === JSON.stringify(base) ? null : next;
}

export function InspectionForm({
  complaint,
  prefillArea,
  onCancel,
  onCreated,
}: {
  complaint: ComplaintSummary;
  prefillArea?: ActivityView;
  onCancel: () => void;
  onCreated: () => void;
}) {
  const [start] = useState<Values>(() => initial(complaint, prefillArea));
  const [form, setForm] = useState<Values>(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [restored, setRestored] = useState(false);
  const saved = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { upload, isUploading } = useUpload();
  const crossLookup = useRef(0);
  const crossStreetEdited = useRef(false);
  const key = prefillArea ? `${draftKey(complaint.id)}:area:${prefillArea.id}` : draftKey(complaint.id);
  const areaPhotos = prefillArea?.photos.filter(p => Boolean(p.url)) ?? [];

  // Keep a draft on this phone, so a closed tab or dropped signal doesn't lose the inspection.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      const draft = raw ? readDraft((JSON.parse(raw) as { form?: unknown }).form, start) : null;
      if (draft) {
        setForm(draft);
        toast.info('Restored your unsaved inspection on this phone.', { id: `inspection-draft-${complaint.id}` });
      }
    } catch { /* a broken draft is ignored */ }
    setRestored(true);
  }, [key, start, complaint.id]);
  useEffect(() => {
    if (!restored || saved.current) return;
    try {
      if (JSON.stringify(form) === JSON.stringify(start)) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify({ form, savedAt: new Date().toISOString() }));
    } catch { /* storage full or blocked */ }
  }, [form, restored, start, key]);

  const clearErrors = (...keys: string[]) => setErrors(current => keys.some(item => item in current) ? Object.fromEntries(Object.entries(current).filter(([item]) => !keys.includes(item))) : current);
  const set = <K extends keyof Values>(field: K, value: Values[K]) => {
    setForm(current => ({ ...current, [field]: value }));
    clearErrors(field, ...(field === 'signsObserved' || field === 'noActivityObserved' ? ['pestsObserved', 'activityLevel'] : []));
  };
  const fileUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const items = await Promise.all(Array.from(files).map(async file => ({ ...(await upload(file)), filename: file.name })));
      setForm(current => ({ ...current, photosOrMaps: [...current.photosOrMaps, ...items.map(item => ({ url: item.url, filename: item.filename }))] }));
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Photo upload failed.'); }
  };
  const locateMe = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) { toast.error('This phone cannot share its location. Drop the pin on the map.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        setForm(current => ({ ...current, latitude: Number(position.coords.latitude.toFixed(6)), longitude: Number(position.coords.longitude.toFixed(6)) }));
        setLocating(false);
      },
      error => {
        setLocating(false);
        toast.error(error.code === error.PERMISSION_DENIED ? 'Location is blocked. Allow it in your browser, or drop the pin on the map.' : 'Could not find your location. Drop the pin on the map.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const checked = schema.safeParse(form);
    if (!checked.success) {
      const next: Record<string, string> = {};
      checked.error.issues.forEach(issue => { const field = issue.path[0]; if (field && !next[String(field)]) next[String(field)] = issue.message; });
      setErrors(next);
      toast.error('Some answers need a fix. They are marked in red.');
      requestAnimationFrame(() => formRef.current?.querySelector('[role="alert"]')?.closest('div')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setErrors({}); setSaving(true);
    try {
      const values = checked.data;
      const result = await createInspectionReport({ data: {
        complaintId: complaint.id, submissionKey: crypto.randomUUID(), existingActivityAreaId: prefillArea?.id, dateObserved: values.dateObserved, location: values.location,
        crossStreet: values.crossStreet, zipCode: values.zipCode, latitude: values.latitude, longitude: values.longitude,
        noActivityObserved: values.noActivityObserved, pestsObserved: values.noActivityObserved ? [] : values.pestsObserved,
        signsObserved: values.noActivityObserved ? [] : values.signsObserved, activityLevel: values.noActivityObserved ? null : values.activityLevel || null,
        otherActivity: values.otherActivity, treeWellsWithActivity: values.treeWellsWithActivity === '' ? null : Number(values.treeWellsWithActivity),
        catchBasinsWithActivity: values.catchBasinsWithActivity === '' ? null : Number(values.catchBasinsWithActivity),
        foodAndGarbageSources: values.foodAndGarbageSources, harborageSitesObserved: values.harborageSitesObserved,
        additionalInformation: values.additionalInformation, photosOrMaps: values.photosOrMaps,
      } });
      saved.current = true;
      try { window.localStorage.removeItem(key); } catch { /* ignore */ }
      if (result.sent) toast.success('Inspection saved and emailed to Pestec.');
      else if (result.deliveryReason === 'test_inbox') toast.info('Inspection saved and emailed to the test inbox only. Nothing went to Pestec.');
      else if (result.deliveryReason === 'no_activity') toast.success('Inspection saved. No activity was observed, so nothing was sent to Pestec.');
      else if (result.deliveryReason === 'no_recipient') toast.warning('Inspection saved. Add the Pestec email address in Settings before sending.');
      else toast.warning('Inspection saved, but the Pestec email was not sent. You can retry from the report.');
      onCreated();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the inspection. Your entries are still here.'); }
    finally { setSaving(false); }
  };

  const busy = saving || isUploading;
  const saveLabel = saving ? 'Saving and sending…' : isUploading ? 'Uploading photos…' : 'Save activity report';

  return (
    <div className="mx-auto w-full max-w-4xl pb-10">
      <Button variant="ghost" className="mb-4 -ml-3 h-11" onClick={onCancel}><ArrowLeft className="mr-2 h-4 w-4" />Back to complaint</Button>
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {prefillArea ? 'Request sewer baiting from activity area' : 'Record field activity'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Complaint <span className="font-mono text-foreground">{complaint.complaintId}</span> · {complaint.address}
          {prefillArea ? ` · Prefilled from ${prefillArea.location}` : ''}
        </p>
      </div>
      <form ref={formRef} onSubmit={submit} noValidate className="space-y-7 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Date activity observed" error={errors.dateObserved}><DatePicker className="h-11" value={toDate(form.dateObserved)} onChange={date => set('dateObserved', date ? localDate(date) : '')} /></Field>
          <Field label="Activity location" htmlFor="inspectionLocation" error={errors.location}><Input id="inspectionLocation" className={fieldInputClass} value={form.location} onChange={event => set('location', event.target.value)} /></Field>
        </div>
        <div className="space-y-2">
          <LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => {
            setForm(current => ({ ...current, latitude: point.latitude, longitude: point.longitude, location: point.address || current.location, zipCode: point.zipCode || current.zipCode }));
            const sequence = ++crossLookup.current;
            if (crossStreetEdited.current) return;
            void lookupCrossStreet({ data: { latitude: point.latitude, longitude: point.longitude, street: point.street || undefined } })
              .then(result => { if (sequence === crossLookup.current && result.crossStreet && !crossStreetEdited.current) set('crossStreet', result.crossStreet); })
              .catch(() => {});
          }} />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" onClick={locateMe} disabled={locating}>
              {locating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Crosshair className="mr-2 h-4 w-4" />}{locating ? 'Finding you…' : 'Use my location'}
            </Button>
            <p className="text-xs text-muted-foreground">Tap while standing at the spot. It moves the pin only.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2">
          <Field label="Cross street" htmlFor="inspectionCrossStreet"><Input id="inspectionCrossStreet" className={fieldInputClass} value={form.crossStreet} onChange={event => { crossStreetEdited.current = true; set('crossStreet', event.target.value); }} /></Field>
          <Field label="ZIP code" htmlFor="inspectionZip"><Input id="inspectionZip" inputMode="numeric" autoComplete="postal-code" className={fieldInputClass} value={form.zipCode} onChange={event => set('zipCode', event.target.value)} /></Field>
        </div>
        <ToggleRow id="noActivityObserved" checked={form.noActivityObserved} onChange={checked => set('noActivityObserved', checked)} label="No rodent or cockroach activity observed" description="This records the investigation as complete with no activity found." />
        {!form.noActivityObserved && <>
          <Field label="Pests observed" hint="Select every pest observed, including cockroaches." error={errors.pestsObserved}>
            <MultiChips name="Pests observed" options={pests} value={form.pestsObserved} onChange={value => set('pestsObserved', value)} />
          </Field>
          <Field label="Signs observed" hint="Select any evidence observed during the investigation.">
            <MultiChips name="Signs observed" options={signs} value={form.signsObserved} onChange={value => set('signsObserved', value)} />
          </Field>
          <Field label="Activity level" error={errors.activityLevel}>
            <ChoiceChips name="Activity level" columns={3} options={activityLevels} value={form.activityLevel || null} onChange={value => set('activityLevel', value)} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Tree wells with activity" htmlFor="treeWells" error={errors.treeWellsWithActivity}><Input id="treeWells" inputMode="numeric" pattern="[0-9]*" className={fieldInputClass} value={form.treeWellsWithActivity} onChange={event => set('treeWellsWithActivity', event.target.value)} /></Field>
            <Field label="Catch basins with activity" htmlFor="catchBasins" error={errors.catchBasinsWithActivity}><Input id="catchBasins" inputMode="numeric" pattern="[0-9]*" className={fieldInputClass} value={form.catchBasinsWithActivity} onChange={event => set('catchBasinsWithActivity', event.target.value)} /></Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Food or garbage sources" htmlFor="foodSources"><Textarea id="foodSources" rows={3} className={fieldTextareaClass} value={form.foodAndGarbageSources} onChange={event => set('foodAndGarbageSources', event.target.value)} /></Field>
            <Field label="Harborage sites observed" htmlFor="harborage"><Textarea id="harborage" rows={3} className={fieldTextareaClass} value={form.harborageSitesObserved} onChange={event => set('harborageSitesObserved', event.target.value)} /></Field>
          </div>
          <Field label="Other activity" htmlFor="otherActivity"><Textarea id="otherActivity" rows={3} className={fieldTextareaClass} value={form.otherActivity} onChange={event => set('otherActivity', event.target.value)} /></Field>
        </>}
        <Field label="Additional inspection information" htmlFor="additionalInformation"><Textarea id="additionalInformation" rows={3} className={fieldTextareaClass} placeholder="Record observed conditions only. Do not include complainant identity or contact details." value={form.additionalInformation} onChange={event => set('additionalInformation', event.target.value)} /></Field>
        <section className="space-y-3 rounded-xl border border-dashed p-4">
          <div><p className="text-sm font-semibold">Inspection photos or maps</p><p className="field-help">Attach field evidence only; avoid personal information.</p></div>
          {areaPhotos.length > 0 && (
            <div className="space-y-2 rounded-lg border bg-background p-3">
              <p className="text-xs font-semibold text-foreground">
                Activity area photos (choose up to 3 to include with Pestec referral)
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {areaPhotos.map((photo, idx) => {
                  const selected = form.photosOrMaps.some(item => item.url === photo.url);
                  return (
                    <button
                      key={`${photo.url}-${idx}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        const res = toggleAreaPhotoSelection(form.photosOrMaps, photo, 3);
                        if (res.atLimit) {
                          toast.info('Deselect one photo first (up to 3 area photos can be copied to Pestec).');
                          return;
                        }
                        set('photosOrMaps', res.next.map(p => ({ url: p.url, filename: p.filename || `photo-${idx + 1}.jpg` })));
                      }}
                      className={`relative overflow-hidden rounded-lg border-2 text-left transition ${
                        selected ? 'border-primary ring-2 ring-primary/30' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={photo.url} alt={photo.filename || `Area photo ${idx + 1}`} className="h-16 w-full object-cover" />
                      <span className={`block truncate px-1.5 py-0.5 text-[11px] font-medium ${selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                        {selected ? 'Selected' : 'Tap to use'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <label htmlFor="inspectionPhotos" className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg bg-muted/60 px-4 py-4 text-sm font-medium hover:bg-muted">{isUploading ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <Upload className="h-4 w-4 text-primary" />}{isUploading ? 'Uploading…' : 'Add photos or maps'}</label>
          <input id="inspectionPhotos" type="file" multiple accept="image/*,.pdf" disabled={isUploading} className="sr-only" onChange={event => { void fileUpload(event.target.files); event.currentTarget.value = ''; }} />
          {form.photosOrMaps.map((file, index) => <div key={`${file.url}-${index}`} className="flex items-center gap-2 text-sm"><Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{file.filename}</span><Button type="button" size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label={`Remove ${file.filename}`} onClick={() => set('photosOrMaps', form.photosOrMaps.filter((_, itemIndex) => itemIndex !== index))}><X className="h-4 w-4" /></Button></div>)}
        </section>
        <div className="border-t pt-5 sm:hidden">
          <Button type="button" variant="outline" className="h-11 w-full" onClick={onCancel}>Cancel</Button>
        </div>
        {/* On phones Save stays pinned to the bottom of the screen; from sm up it sits in the form footer. */}
        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 rounded-b-2xl border-t bg-card/95 px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:m-0 sm:flex sm:justify-end sm:gap-3 sm:rounded-none sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-5 sm:backdrop-blur-none">
          <Button type="button" variant="outline" className="hidden sm:inline-flex" onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={busy} className="h-12 w-full text-base sm:h-9 sm:w-auto sm:min-w-52 sm:text-sm">
            {saving || isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}{saveLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}
