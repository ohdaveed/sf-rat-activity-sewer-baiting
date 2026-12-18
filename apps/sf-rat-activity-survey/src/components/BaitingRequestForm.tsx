import { useState } from 'react';
import { z } from 'zod';
import { AlertCircle, ArrowLeft, Check, Paperclip, Upload, X } from 'lucide-react';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { Checkbox } from '@project/components/ui/checkbox';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { createBaitingRequest } from '../lib/reports.functions';
import type { AttachmentRef } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';

const signs = ['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows'] as const;
export type PendingBaiting = {
  submissionKey: string; location: string; crossStreet: string; dateObserved: string; complaintId: string; observedRodentActivity: (typeof signs[number])[];
  foodAndGarbageSources: string; harborageSitesObserved: string; additionalInformation: string;
  photosOrMaps: AttachmentRef[]; zipCode: string; latitude?: number; longitude?: number;
};
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const isAllowed = (file: File) => /\.(doc|docx|pdf|png|jpe?g|gif|webp|heic|mp4|mov|avi|m4v)$/i.test(file.name) || file.type === 'application/pdf' || file.type.startsWith('image/') || file.type.startsWith('video/') || file.type === 'application/msword' || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const schema = z.object({
  location: z.string().trim().min(1, 'Enter the sewer location.'), crossStreet: z.string().max(500), dateObserved: z.string().min(1, 'Choose the date rodent activity was observed.'),
  complaintId: z.string().max(100), observedRodentActivity: z.array(z.enum(signs)).min(1, 'Select at least one sign of rodent activity.'),
  foodAndGarbageSources: z.string().max(5000), harborageSitesObserved: z.string().max(5000), additionalInformation: z.string().max(5000),
  photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).max(3), zipCode: z.string(),
  latitude: z.number().optional(), longitude: z.number().optional(),
});
type Values = z.infer<typeof schema>;
const blank = (): Values => ({ location: '', crossStreet: '', dateObserved: localDate(), complaintId: '', observedRodentActivity: [], foodAndGarbageSources: '', harborageSitesObserved: '', additionalInformation: '', photosOrMaps: [], zipCode: '', latitude: undefined, longitude: undefined });

export function BaitingRequestForm({ onBack, onSubmitted, onQueue }: { onBack: () => void; onSubmitted: () => void; onQueue: (request: PendingBaiting) => void }) {
  const [form, setForm] = useState<Values>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [locationMode, setLocationMode] = useState<'address' | 'intersection'>('address');
  const [saving, setSaving] = useState(false);
  const { upload, isUploading } = useUpload();
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setForm(current => ({ ...current, [key]: value }));
  const toggleSign = (sign: typeof signs[number], checked: boolean) => set('observedRodentActivity', checked ? [...form.observedRodentActivity, sign] : form.observedRodentActivity.filter(item => item !== sign));
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const incoming = Array.from(files);
    if (form.photosOrMaps.length + incoming.length > 3) { toast.error('Choose no more than 3 files.'); return; }
    const invalid = incoming.find(file => !isAllowed(file) || file.size > 10 * 1024 * 1024);
    if (invalid) { toast.error(`${invalid.name}: choose a Word, PDF, image, or video file up to 10 MB.`); return; }
    try {
      const saved = await Promise.all(incoming.map(async file => ({ ...(await upload(file)), filename: file.name, mimeType: file.type })));
      set('photosOrMaps', [...form.photosOrMaps, ...saved]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not upload these files.'); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) { const next: Record<string, string> = {}; parsed.error.issues.forEach(issue => { if (issue.path[0]) next[String(issue.path[0])] = issue.message; }); setErrors(next); toast.error('Check the highlighted answers.'); return; }
    setErrors({}); setSaving(true);
    const payload: PendingBaiting = { ...parsed.data, submissionKey: crypto.randomUUID() };
    try {
      if (!navigator.onLine) {
        onQueue(payload);
        toast.warning('Saved to Pending Sync. It will be sent when you are back online.');
        onSubmitted();
        return;
      }
      const result = await createBaitingRequest({ data: payload });
      if (result.sent) toast.success('Request saved and emailed to Pestec. Your copy list and work email were included.');
      else if (result.reason === 'no_recipient') toast.warning('Request saved. Add a Pestec recipient in Settings before sending.');
      else toast.warning('Request saved, but Pestec delivery did not complete. You can retry it from the request list.');
      onSubmitted();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the request. Your answers are still here.'); }
    finally { setSaving(false); }
  };
  const error = (key: string) => errors[key] && <p className="text-xs text-destructive" role="alert">{errors[key]}</p>;

  return <div className="mx-auto w-full max-w-3xl space-y-5 pb-14">
    <Button variant="ghost" className="-ml-3" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back to baiting requests</Button>
    <header><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Standalone field request</p><h1 className="mt-1 text-3xl font-bold">Sewer Baiting Request Form</h1><p className="mt-2 text-sm text-muted-foreground">Use this form to request sewer baiting in response to observed rodent activity. Your name and work email are added automatically and copied to Pestec.</p></header>
    <form onSubmit={submit} className="space-y-6 rounded-xl border bg-card p-5 sm:p-7">
      <Question number="1" title="Location of Sewer" required><div className="flex gap-1 rounded-md bg-muted p-1" role="group" aria-label="Location type"><Button type="button" size="sm" variant={locationMode === 'address' ? 'default' : 'ghost'} onClick={() => { setLocationMode('address'); set('crossStreet', ''); }}>Street address</Button><Button type="button" size="sm" variant={locationMode === 'intersection' ? 'default' : 'ghost'} onClick={() => setLocationMode('intersection')}>Intersection</Button></div><div className="space-y-2"><Label htmlFor="request-location">{locationMode === 'intersection' ? 'First street' : 'Street address'}</Label><Input id="request-location" value={form.location} onChange={event => set('location', event.target.value)} placeholder={locationMode === 'intersection' ? 'First street name' : 'Street address'} aria-describedby={errors.location ? 'location-error' : undefined} />{error('location')}</div>{locationMode === 'intersection' && <div className="space-y-2"><Label htmlFor="request-cross-street">Second street</Label><Input id="request-cross-street" value={form.crossStreet} onChange={event => set('crossStreet', event.target.value)} placeholder="Second street name" />{error('crossStreet')}</div>}<LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => setForm(current => ({ ...current, latitude: point.latitude, longitude: point.longitude, zipCode: point.zipCode || current.zipCode }))} />{form.latitude != null && form.longitude != null && Number.isFinite(form.latitude) && Number.isFinite(form.longitude) ? <p className="text-xs font-medium text-muted-foreground">GPS coordinates: {form.latitude.toFixed(6)}, {form.longitude.toFixed(6)} · ZIP {form.zipCode || 'not found'}</p> : <p className="text-xs text-muted-foreground">Place a pin to include GPS coordinates and ZIP code with the request.</p>}</Question>
      <Question number="2" title="Date Rodent Activity Was Observed" required><p className="text-sm text-muted-foreground">Please enter the date you observed the rodent activity.</p><DatePicker value={toDate(form.dateObserved)} onChange={date => set('dateObserved', date ? localDate(date) : '')} />{error('dateObserved')}</Question>
      <Question number="3" title="Complaint ID (if applicable)"><p className="text-sm text-muted-foreground">Enter the associated complaint ID, if available.</p><Input value={form.complaintId} onChange={event => set('complaintId', event.target.value)} placeholder="Complaint ID" />{error('complaintId')}</Question>
      <Question number="4" title="Observed Rodent Activity" required><p className="text-sm text-muted-foreground">Select all signs of rodent activity you have observed at the location:</p><fieldset className="grid gap-2 sm:grid-cols-2"><legend className="sr-only">Select observed rodent activity</legend>{signs.map(sign => <label key={sign} className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-3 text-sm"><Checkbox checked={form.observedRodentActivity.includes(sign)} onCheckedChange={checked => toggleSign(sign, checked === true)} />{sign}</label>)}</fieldset>{error('observedRodentActivity')}</Question>
      <Question number="5" title="Food and Garbage Sources"><p className="text-sm text-muted-foreground">Describe any food or garbage sources observed, including their location. If associated with a business or restaurant, please include the name.</p><Textarea rows={4} value={form.foodAndGarbageSources} onChange={event => set('foodAndGarbageSources', event.target.value)} />{error('foodAndGarbageSources')}</Question>
      <Question number="6" title="Harborage Sites Observed"><p className="text-sm text-muted-foreground">List any potential rodent harborage sites (e.g., clutter, overgrown vegetation, planter boxes, tree wells with burrows) and their locations.</p><Textarea rows={4} value={form.harborageSitesObserved} onChange={event => set('harborageSitesObserved', event.target.value)} />{error('harborageSitesObserved')}</Question>
      <Question number="7" title="Additional Information"><p className="text-sm text-muted-foreground">Use this space to provide any other relevant details.</p><Textarea rows={4} value={form.additionalInformation} onChange={event => set('additionalInformation', event.target.value)} />{error('additionalInformation')}</Question>
      <Question number="8" title="Upload Photos or Maps (Optional)"><p className="text-sm text-muted-foreground">You may upload up to 3 files (max 10 MB each) such as photos or screenshots from Google Maps that may assist Pestec.</p><label htmlFor="baiting-files" className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/30 px-4 py-5 text-sm font-medium hover:bg-muted"><Upload className="h-4 w-4" />{isUploading ? 'Uploading…' : 'Choose files'}</label><input id="baiting-files" className="sr-only" type="file" multiple accept=".doc,.docx,.pdf,image/*,video/*" disabled={isUploading || form.photosOrMaps.length >= 3} onChange={event => { void addFiles(event.target.files); event.currentTarget.value = ''; }} /><p className="text-xs text-muted-foreground">Word, PDF, image, and video files · 3 files maximum · 10 MB per file</p><ul className="space-y-2">{form.photosOrMaps.map((file, index) => <li key={`${file.url}-${index}`} className="flex min-w-0 items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"><Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{file.filename}</span><Button type="button" variant="ghost" size="icon" aria-label={`Remove ${file.filename}`} onClick={() => set('photosOrMaps', form.photosOrMaps.filter((_, item) => item !== index))}><X className="h-4 w-4" /></Button></li>)}</ul>{error('photosOrMaps')}</Question>
      <div className="flex items-start gap-2 rounded-md bg-primary/5 p-3 text-xs text-muted-foreground"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p>Personal data is not part of this request. Pestec receives the eight answers, map details, and attached field evidence; your staff name/email are included as the requester.</p></div>
      <div className="flex flex-col-reverse justify-end gap-2 border-t pt-4 sm:flex-row"><Button type="button" variant="outline" onClick={onBack}>Cancel</Button><Button type="submit" disabled={saving || isUploading}><Check className="mr-2 h-4 w-4" />{saving ? 'Saving request…' : 'Submit request'}</Button></div>
    </form>
  </div>;
}

function Question({ number, title, required, children }: { number: string; title: string; required?: boolean; children: React.ReactNode }) {
  return <section className="space-y-3 border-b pb-5 last:border-0"><div className="flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">{number}</span><h2 className="pt-1 text-base font-semibold">{title}{required && <span className="ml-1 text-destructive" aria-label="required">*</span>}</h2></div><div className="space-y-3 pl-10">{children}</div></section>;
}
