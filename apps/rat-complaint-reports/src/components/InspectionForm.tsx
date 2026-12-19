import { useRef, useState } from 'react';
import { z } from 'zod';
import { ArrowLeft, Check, Paperclip, Upload, X } from 'lucide-react';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { Checkbox } from '@project/components/ui/checkbox';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { createInspectionReport } from '../lib/reports.functions';
import { lookupCrossStreet } from '../lib/location.functions';
import type { ComplaintSummary, AttachmentRef } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';

const pests = ['Rats', 'Mice', 'Cockroaches', 'Other pest'] as const;
const signs = ['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'] as const;
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const schema = z.object({
  dateObserved: z.string().min(1, 'Choose the inspection date.'), location: z.string().trim().min(1, 'Enter the inspection location.'),
  noActivityObserved: z.boolean(), pestsObserved: z.array(z.enum(pests)), signsObserved: z.array(z.enum(signs)),
  activityLevel: z.enum(['', 'Low', 'Moderate', 'High']), otherActivity: z.string(),
  treeWellsWithActivity: z.string().refine(value => value === '' || (Number.isInteger(Number(value)) && Number(value) >= 0), 'Enter a whole number of zero or more.'),
  catchBasinsWithActivity: z.string().refine(value => value === '' || (Number.isInteger(Number(value)) && Number(value) >= 0), 'Enter a whole number of zero or more.'),
  foodAndGarbageSources: z.string(),
  harborageSitesObserved: z.string(), additionalInformation: z.string(), zipCode: z.string(), crossStreet: z.string(),
  latitude: z.number().optional(), longitude: z.number().optional(), photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string() })),
}).superRefine((value, ctx) => {
  if (!value.noActivityObserved && !value.pestsObserved.length && !value.signsObserved.length) {
    ctx.addIssue({ code: 'custom', path: ['pestsObserved'], message: 'Select an observed pest or sign, or mark no activity observed.' });
  }
});

type Values = z.infer<typeof schema>;
const initial = (complaint: ComplaintSummary): Values => ({
  dateObserved: localDate(), location: complaint.address, noActivityObserved: false, pestsObserved: [], signsObserved: [], activityLevel: '',
  otherActivity: '', treeWellsWithActivity: '', catchBasinsWithActivity: '', foodAndGarbageSources: '', harborageSitesObserved: '',
  additionalInformation: '', zipCode: complaint.zipCode, crossStreet: complaint.crossStreet, latitude: complaint.latitude ?? undefined,
  longitude: complaint.longitude ?? undefined, photosOrMaps: [],
});

export function InspectionForm({ complaint, onCancel, onCreated }: { complaint: ComplaintSummary; onCancel: () => void; onCreated: () => void }) {
  const [form, setForm] = useState<Values>(() => initial(complaint));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { upload, isUploading } = useUpload();
  const crossLookup = useRef(0);
  const crossStreetEdited = useRef(false);
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setForm(current => ({ ...current, [key]: value }));
  const toggle = (key: 'pestsObserved' | 'signsObserved', value: string, checked: boolean) => {
    const current = form[key] as string[];
    set(key, (checked ? [...current, value] : current.filter(item => item !== value)) as never);
  };
  const fileUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const items = await Promise.all(Array.from(files).map(async file => ({ ...(await upload(file)), filename: file.name })));
      set('photosOrMaps', [...form.photosOrMaps, ...items]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Photo upload failed.'); }
  };
  const errorFor = (key: string) => errors[key] ? <p className="mt-1 text-xs text-destructive">{errors[key]}</p> : null;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const checked = schema.safeParse(form);
    if (!checked.success) {
      const next: Record<string, string> = {};
      checked.error.issues.forEach(issue => { if (issue.path[0]) next[String(issue.path[0])] = issue.message; });
      setErrors(next); toast.error('Complete the highlighted inspection fields.'); return;
    }
    setErrors({}); setSaving(true);
    try {
      const values = checked.data;
      const result = await createInspectionReport({ data: {
        complaintId: complaint.id, submissionKey: crypto.randomUUID(), dateObserved: values.dateObserved, location: values.location,
        crossStreet: values.crossStreet, zipCode: values.zipCode, latitude: values.latitude, longitude: values.longitude,
        noActivityObserved: values.noActivityObserved, pestsObserved: values.noActivityObserved ? [] : values.pestsObserved,
        signsObserved: values.noActivityObserved ? [] : values.signsObserved, activityLevel: values.noActivityObserved ? null : values.activityLevel || null,
        otherActivity: values.otherActivity, treeWellsWithActivity: values.treeWellsWithActivity === '' ? null : Number(values.treeWellsWithActivity),
        catchBasinsWithActivity: values.catchBasinsWithActivity === '' ? null : Number(values.catchBasinsWithActivity),
        foodAndGarbageSources: values.foodAndGarbageSources, harborageSitesObserved: values.harborageSitesObserved,
        additionalInformation: values.additionalInformation, photosOrMaps: values.photosOrMaps,
      } });
      if (result.sent) toast.success('Inspection saved and emailed to Pestec.');
      else if (result.deliveryReason === 'test_inbox') toast.info('Inspection saved. Test mode: emailed to the test inbox only. Nothing went to Pestec, and the request is still Not sent.');
      else if (result.deliveryReason === 'no_activity') toast.success('Inspection saved. No activity was observed, so nothing was sent to Pestec.');
      else if (result.deliveryReason === 'no_recipient') toast.warning('Inspection saved. Add the Pestec email address in Settings before sending.');
      else toast.warning('Inspection saved, but the Pestec email was not sent. You can retry from the report.');
      onCreated();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the inspection. Your entries are still here.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="mx-auto w-full max-w-4xl pb-10">
      <Button variant="ghost" className="mb-5 -ml-3" onClick={onCancel}><ArrowLeft className="mr-2 h-4 w-4" />Back to complaint</Button>
      <div className="mb-6 flex items-start gap-4"><div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Record field activity</h1><p className="mt-2 text-sm text-muted-foreground">Complaint <span className="font-mono text-foreground">{complaint.complaintId}</span> · {complaint.address}</p></div></div>
      <form onSubmit={submit} className="space-y-7 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2"><Label>Date activity observed</Label><DatePicker value={toDate(form.dateObserved)} onChange={date => set('dateObserved', date ? localDate(date) : '')} />{errorFor('dateObserved')}</div>
          <div className="space-y-2"><Label htmlFor="inspectionLocation">Activity location</Label><Input id="inspectionLocation" value={form.location} onChange={event => set('location', event.target.value)} />{errorFor('location')}</div>
        </div>
        <LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => {
          setForm(current => ({ ...current, latitude: point.latitude, longitude: point.longitude, location: point.address || current.location, zipCode: point.zipCode || current.zipCode }));
          const sequence = ++crossLookup.current;
          if (crossStreetEdited.current) return;
          void lookupCrossStreet({ data: { latitude: point.latitude, longitude: point.longitude, street: point.street || undefined } })
            .then(result => { if (sequence === crossLookup.current && result.crossStreet && !crossStreetEdited.current) set('crossStreet', result.crossStreet); })
            .catch(() => {});
        }} />
        <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="inspectionCrossStreet">Cross street</Label><Input id="inspectionCrossStreet" value={form.crossStreet} onChange={event => { crossStreetEdited.current = true; set('crossStreet', event.target.value); }} /></div><div className="space-y-2"><Label htmlFor="inspectionZip">ZIP code</Label><Input id="inspectionZip" value={form.zipCode} onChange={event => set('zipCode', event.target.value)} /></div></div>
        <div className="rounded-xl border p-4">
          <label className="flex cursor-pointer items-start gap-3"><Checkbox checked={form.noActivityObserved} onCheckedChange={checked => set('noActivityObserved', checked === true)} /><span><span className="block text-sm font-semibold">No rodent or cockroach activity observed</span><span className="mt-1 block text-xs text-muted-foreground">This records the investigation as complete with no activity found.</span></span></label>
        </div>
        {!form.noActivityObserved && <>
          <section className="space-y-3"><div><h2 className="font-semibold">Pests observed</h2><p className="field-help">Select every pest observed, including cockroaches.</p></div><div className="grid gap-2 sm:grid-cols-2">{pests.map(pest => <label key={pest} className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 text-sm"><Checkbox checked={form.pestsObserved.includes(pest)} onCheckedChange={checked => toggle('pestsObserved', pest, checked === true)} />{pest}</label>)}</div>{errorFor('pestsObserved')}</section>
          <section className="space-y-3"><div><h2 className="font-semibold">Signs observed</h2><p className="field-help">Select any evidence observed during the investigation.</p></div><div className="grid gap-2 sm:grid-cols-2">{signs.map(sign => <label key={sign} className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 text-sm"><Checkbox checked={form.signsObserved.includes(sign)} onCheckedChange={checked => toggle('signsObserved', sign, checked === true)} />{sign}</label>)}</div></section>
          <div className="grid gap-5 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="activityLevel">Activity level</Label><select id="activityLevel" value={form.activityLevel} onChange={event => set('activityLevel', event.target.value as Values['activityLevel'])} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Not assessed</option><option>Low</option><option>Moderate</option><option>High</option></select></div>
            <div className="space-y-2"><Label htmlFor="treeWells">Tree wells with activity</Label><Input id="treeWells" type="number" min="0" step="1" value={form.treeWellsWithActivity} onChange={event => set('treeWellsWithActivity', event.target.value)} />{errorFor('treeWellsWithActivity')}</div>
            <div className="space-y-2"><Label htmlFor="catchBasins">Catch basins with activity</Label><Input id="catchBasins" type="number" min="0" step="1" value={form.catchBasinsWithActivity} onChange={event => set('catchBasinsWithActivity', event.target.value)} />{errorFor('catchBasinsWithActivity')}</div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="foodSources">Food or garbage sources</Label><Textarea id="foodSources" rows={3} value={form.foodAndGarbageSources} onChange={event => set('foodAndGarbageSources', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="harborage">Harborage sites observed</Label><Textarea id="harborage" rows={3} value={form.harborageSitesObserved} onChange={event => set('harborageSitesObserved', event.target.value)} /></div></div>
          <div className="space-y-2"><Label htmlFor="otherActivity">Other activity</Label><Textarea id="otherActivity" rows={3} value={form.otherActivity} onChange={event => set('otherActivity', event.target.value)} /></div>
        </>}
        <div className="space-y-2"><Label htmlFor="additionalInformation">Additional inspection information</Label><Textarea id="additionalInformation" rows={3} placeholder="Record observed conditions only. Do not include complainant identity or contact details." value={form.additionalInformation} onChange={event => set('additionalInformation', event.target.value)} /></div>
        <section className="space-y-3 rounded-xl border border-dashed p-4"><div><Label htmlFor="inspectionPhotos">Inspection photos or maps</Label><p className="field-help">Attach field evidence only; avoid personal information.</p></div><label htmlFor="inspectionPhotos" className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-muted/60 px-4 py-5 text-sm font-medium hover:bg-muted"><Upload className="h-4 w-4 text-primary" />{isUploading ? 'Uploading…' : 'Add photos or maps'}</label><input id="inspectionPhotos" type="file" multiple accept="image/*,.pdf" disabled={isUploading} className="sr-only" onChange={event => { void fileUpload(event.target.files); event.currentTarget.value = ''; }} />{form.photosOrMaps.map((file, index) => <div key={`${file.url}-${index}`} className="flex items-center gap-2 text-sm"><Paperclip className="h-4 w-4 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{file.filename}</span><Button type="button" size="icon" variant="ghost" aria-label={`Remove ${file.filename}`} onClick={() => set('photosOrMaps', form.photosOrMaps.filter((_, itemIndex) => itemIndex !== index))}><X className="h-4 w-4" /></Button></div>)}</section>
        <div className="flex flex-col-reverse justify-end gap-3 border-t pt-5 sm:flex-row"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving || isUploading} className="min-w-52"><Check className="mr-2 h-4 w-4" />{saving ? 'Saving and sending…' : 'Save activity report'}</Button></div>
      </form>
    </div>
  );
}
