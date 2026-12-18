import { useState } from 'react';
import { z } from 'zod';
import { ArrowLeft, FileText, MapPinned, Paperclip, Upload, X } from 'lucide-react';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { createComplaint } from '../lib/reports.functions';
import type { ComplaintSummary, AttachmentRef } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';

type IntakeValues = {
  complaintId: string; caseNumber: string; dateReceived: string; locationType: string; complaintType: string;
  methodReceived: string; address: string; locationId: string; crossStreet: string; unitNumber: string; blockLot: string;
  zipCode: string; latitude?: number; longitude?: number; facilityName: string; facilityOwnership: string;
  facilityContactName: string; facilityContactPhone: string; facilityContactEmail: string; complaintDetails: string;
  sourceDocuments: AttachmentRef[];
};
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const schema = z.object({
  complaintId: z.string().trim().max(100), caseNumber: z.string(), dateReceived: z.string(),
  locationType: z.string().trim().min(1, 'Enter a location type.'),
  complaintType: z.string().trim().min(1, 'Choose or enter a complaint type.'),
  methodReceived: z.enum(['', '311', 'Phone', 'Email', 'Walk-in', 'Referral']), address: z.string().trim().min(1, 'Enter the location address.'),
  locationId: z.string(), crossStreet: z.string(), unitNumber: z.string(), blockLot: z.string(), zipCode: z.string(),
  latitude: z.number().optional(), longitude: z.number().optional(), facilityName: z.string(), facilityOwnership: z.string(),
  facilityContactName: z.string(), facilityContactPhone: z.string(), facilityContactEmail: z.string().email('Enter a valid email address.').or(z.literal('')),
  complaintDetails: z.string().trim().min(1, 'Enter the complaint details.'), sourceDocuments: z.array(z.object({ url: z.string().url(), filename: z.string() })),
});
const initialValues = (): IntakeValues => ({
  complaintId: '', caseNumber: '', dateReceived: '', locationType: '', complaintType: 'Animals and Pests / Rats', methodReceived: '',
  address: '', locationId: '', crossStreet: '', unitNumber: '', blockLot: '', zipCode: '', facilityName: '', facilityOwnership: '',
  facilityContactName: '', facilityContactPhone: '', facilityContactEmail: '', complaintDetails: '', sourceDocuments: [],
});

export function ComplaintIntake({ onBack, onCreated }: { onBack: () => void; onCreated: (complaint: ComplaintSummary) => void }) {
  const [form, setForm] = useState<IntakeValues>(initialValues);
  const [locationMode, setLocationMode] = useState<'address' | 'intersection'>('address');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { upload, isUploading } = useUpload();
  const set = <K extends keyof IntakeValues>(key: K, value: IntakeValues[K]) => setForm(current => ({ ...current, [key]: value }));
  const fieldError = (key: keyof IntakeValues) => errors[key] ? <p className="mt-1 text-xs text-destructive">{errors[key]}</p> : null;
  const textField = (key: keyof IntakeValues, label: string, placeholder = '', type = 'text') => (
    <div className="space-y-2" key={key}>
      <Label htmlFor={String(key)}>{label}</Label>
      <Input id={String(key)} type={type} value={String(form[key] ?? '')} placeholder={placeholder} onChange={event => set(key, event.target.value as never)} />
      {fieldError(key)}
    </div>
  );
  const selectField = (key: 'locationType' | 'complaintType' | 'methodReceived', label: string, choices: string[]) => (
    <div className="space-y-2" key={key}>
      <Label htmlFor={key}>{label}</Label>
      <select id={key} value={form[key]} onChange={event => set(key, event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Select {label.toLowerCase()}</option>{choices.map(choice => <option key={choice} value={choice}>{choice || 'Not specified'}</option>)}
      </select>
      {fieldError(key)}
    </div>
  );
  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const uploaded = await Promise.all(Array.from(files).map(async file => ({ ...(await upload(file)), filename: file.name })));
      set('sourceDocuments', [...form.sourceDocuments, ...uploaded]);
      toast.success(`${uploaded.length} file${uploaded.length === 1 ? '' : 's'} attached.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'File upload failed.'); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const checked = schema.safeParse(form);
    if (!checked.success) {
      const next: Record<string, string> = {};
      checked.error.issues.forEach(issue => { if (issue.path[0]) next[String(issue.path[0])] = issue.message; });
      setErrors(next);
      toast.error('Check the highlighted fields before saving.');
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const created = await createComplaint({ data: { ...checked.data, complaintId: checked.data.complaintId || undefined, methodReceived: checked.data.methodReceived || undefined } });
      toast.success(`Complaint ${created.complaintId} saved.`);
      onCreated(created);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the complaint. Your answers are still here.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="mx-auto w-full max-w-4xl pb-12">
      <Button variant="ghost" className="mb-5 -ml-3" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back to reports</Button>
      <div className="mb-7 flex items-start gap-4">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><FileText className="h-6 w-6" /></div>
        <div><p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-primary">HHVC intake</p><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">New complaint report</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Enter the HHP complaint details for technician review. Keep the Complaint ID from the source if present; if it is blank, the app assigns one when saved. Complainant identity and contact information are not collected.</p></div>
      </div>
      <form onSubmit={submit} className="space-y-7 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <div className="grid gap-5 sm:grid-cols-2">
          {textField('complaintId', 'Complaint ID (optional)', 'e.g., 420151 or 9-112569')}
          {textField('caseNumber', '311 Case Number', 'Optional')}
          <div className="space-y-2"><Label>Date received <span className="text-muted-foreground">(optional)</span></Label><DatePicker value={toDate(form.dateReceived)} onChange={date => set('dateReceived', date ? localDate(date) : '')} /></div>
          <div className="space-y-2"><Label htmlFor="locationType">Location type</Label><Input id="locationType" list="location-types" value={form.locationType} onChange={event => set('locationType', event.target.value)} placeholder="Choose or enter a location type" /><datalist id="location-types">{['Residential', 'Business', 'Park', 'Street / Sidewalk', 'Other'].map(value => <option key={value} value={value} />)}</datalist>{fieldError('locationType')}</div>
          {selectField('complaintType', 'Complaint type', ['Animals and Pests / Rats', 'Animals and Pests / Mice', 'Animals and Pests / Other'])}
          {selectField('methodReceived', 'Method received (optional)', ['311', 'Phone', 'Email', 'Walk-in', 'Referral'])}
        </div>
        <section className="space-y-4 rounded-xl border bg-background/70 p-4 sm:p-5">
          <div className="flex items-center gap-2"><MapPinned className="h-4 w-4 text-primary" /><h2 className="font-semibold">Complaint location</h2></div>
          <div className="flex gap-1 rounded-md bg-muted p-1" role="group" aria-label="Location entry type"><Button type="button" size="sm" variant={locationMode === 'address' ? 'default' : 'ghost'} onClick={() => setLocationMode('address')}>Street address</Button><Button type="button" size="sm" variant={locationMode === 'intersection' ? 'default' : 'ghost'} onClick={() => setLocationMode('intersection')}>Intersection</Button></div>
          <div className="grid gap-4 sm:grid-cols-2">
            {textField('address', locationMode === 'intersection' ? 'First cross street' : 'Street address', locationMode === 'intersection' ? 'First street' : 'Street number and name')}
            {textField('locationId', 'Location ID (optional)', 'Existing location ID')}
          </div>
          <LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => {
            setForm(current => ({ ...current, latitude: point.latitude, longitude: point.longitude, address: point.address || current.address, zipCode: point.zipCode || current.zipCode }));
          }} />
          <div className="grid gap-4 sm:grid-cols-2">{textField('crossStreet', locationMode === 'intersection' ? 'Second cross street' : 'Cross street')}{textField('unitNumber', 'Unit number')}{textField('blockLot', 'Block / lot')}{textField('zipCode', 'ZIP code', 'e.g., 94103')}</div>
        </section>
        <section className="space-y-4">
          <h2 className="font-semibold">Facility details <span className="font-normal text-muted-foreground">(optional)</span></h2>
          <div className="grid gap-4 sm:grid-cols-2">{textField('facilityName', 'Business name / facility name')}{textField('facilityOwnership', 'Permit owner')}{textField('facilityContactName', 'Facility contact')}{textField('facilityContactPhone', 'Contact phone', '', 'tel')}{textField('facilityContactEmail', 'Contact email', '', 'email')}</div>
        </section>
        <section className="space-y-2"><Label htmlFor="complaintDetails">Complaint details</Label><Textarea id="complaintDetails" rows={5} placeholder="Record the complaint description without complainant identity or contact details." value={form.complaintDetails} onChange={event => set('complaintDetails', event.target.value)} />{fieldError('complaintDetails')}</section>
        <section className="space-y-3 rounded-xl border border-dashed p-4">
          <div><Label htmlFor="sourceDocuments">Copy of the received complaint form</Label><p className="field-help">Upload a redacted copy only. Remove complainant name, address, phone, email, and contact dates before attaching.</p></div>
          <label htmlFor="sourceDocuments" className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg bg-muted/60 px-4 py-6 text-center transition-colors hover:bg-muted">
            <Upload className="h-5 w-5 text-primary" /><span className="text-sm font-medium">{isUploading ? 'Uploading…' : 'Choose a redacted file to attach'}</span><span className="text-xs text-muted-foreground">PDFs and supporting files</span>
          </label>
          <input id="sourceDocuments" className="sr-only" type="file" multiple disabled={isUploading} onChange={event => { void uploadFiles(event.target.files); event.currentTarget.value = ''; }} />
          {form.sourceDocuments.length > 0 && <ul className="space-y-2">{form.sourceDocuments.map((file, index) => <li key={`${file.url}-${index}`} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm"><Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{file.filename}</span><Button type="button" size="icon" variant="ghost" aria-label={`Remove ${file.filename}`} onClick={() => set('sourceDocuments', form.sourceDocuments.filter((_, itemIndex) => itemIndex !== index))}><X className="h-4 w-4" /></Button></li>)}</ul>}
        </section>
        <div className="flex flex-col-reverse justify-end gap-3 border-t pt-5 sm:flex-row"><Button type="button" variant="outline" onClick={onBack}>Cancel</Button><Button type="submit" disabled={saving || isUploading} className="min-w-44">{saving ? 'Saving complaint…' : 'Save complaint'}</Button></div>
      </form>
    </div>
  );
}
