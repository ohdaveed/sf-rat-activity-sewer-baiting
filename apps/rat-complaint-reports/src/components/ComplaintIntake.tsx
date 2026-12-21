import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, ExternalLink, MapPinned, Paperclip, Upload } from 'lucide-react';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { createComplaint, listTechnicians } from '../lib/reports.functions';
import { lookupBusinessEmail, lookupCrossStreet, lookupLocationDetails } from '../lib/location.functions';
import { parseComplaintPdf } from '../lib/complaint-parser.functions';
import { redactComplaintPdf } from '../lib/redactComplaintPdf';
import type { ComplaintSummary, AttachmentRef } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';

type IntakeValues = {
  complaintId: string; caseNumber: string; dateReceived: string; locationType: string; complaintType: string;
  methodReceived: string; address: string; locationId: string; crossStreet: string; unitNumber: string; blockLot: string;
  zipCode: string; censusTract: string; latitude?: number; longitude?: number; facilityName: string; facilityWebsite: string; facilityOwnership: string;
  facilityContactName: string; facilityContactPhone: string; facilityContactEmail: string; complaintDetails: string;
  sourceDocuments: AttachmentRef[];
  /** Empty means the person creating the complaint (spec 4.2: required, defaults to the creator). */
  assignedInspectorId: string;
};
type ParsedComplaint = {
  caseNumber: string | null; dateReceived: string | null; locationType: string | null; complaintType: string | null;
  methodReceived: string | null; address: string | null; crossStreet: string | null; unitNumber: string | null;
  zipCode: string | null; facilityName: string | null; complaintDetails: string | null;
};
type ImportItem = { id: string; filename: string; values: IntakeValues; parseFailed: boolean; saved: boolean };
const parsedFields = ['caseNumber', 'dateReceived', 'locationType', 'complaintType', 'methodReceived', 'address', 'crossStreet', 'unitNumber', 'zipCode', 'facilityName', 'complaintDetails'] as const satisfies readonly (keyof ParsedComplaint)[];
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** For complaints that arrive without an ID, such as walk-ins. The server still refuses one that's already used. */
const generatedComplaintId = () => `HHVC-${localDate().replaceAll('-', '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const safeWebsiteUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch { return ''; }
};
const schema = z.object({
  complaintId: z.string().trim().min(1, 'Enter the Complaint ID.').max(40, 'Use 40 characters or fewer.').regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/, 'Use letters, numbers and hyphens only, e.g. 420151 or 9-112569.'), caseNumber: z.string(), dateReceived: z.string().min(1, 'Choose the date the complaint was received.'),
  locationType: z.enum(['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other'], { error: 'Choose a location type.' }),
  complaintType: z.enum(['', 'Rats', 'Mice', 'Other pest']),
  methodReceived: z.enum(['', '311', 'Phone', 'Email', 'Walk-in', 'Referral']), address: z.string().trim().min(1, 'Enter the location address.'),
  locationId: z.string(), crossStreet: z.string(), unitNumber: z.string(), blockLot: z.string(), zipCode: z.string(), censusTract: z.string(),
  latitude: z.number().optional(), longitude: z.number().optional(), facilityName: z.string(), facilityWebsite: z.string().url('Enter a valid website URL.').or(z.literal('')), facilityOwnership: z.string(),
  facilityContactName: z.string(), facilityContactPhone: z.string(), facilityContactEmail: z.string().email('Enter a valid email address.').or(z.literal('')),
  complaintDetails: z.string().trim().min(1, 'Enter the complaint details.'), sourceDocuments: z.array(z.object({ url: z.string().url(), filename: z.string() })),
  assignedInspectorId: z.string(),
});
const initialValues = (): IntakeValues => ({
  complaintId: '', caseNumber: '', dateReceived: localDate(), locationType: '', complaintType: 'Rats', methodReceived: '',
  address: '', locationId: '', crossStreet: '', unitNumber: '', blockLot: '', zipCode: '', censusTract: '', facilityName: '', facilityWebsite: '', facilityOwnership: '',
  facilityContactName: '', facilityContactPhone: '', facilityContactEmail: '', complaintDetails: '', sourceDocuments: [], assignedInspectorId: '',
});

export function ComplaintIntake({ onBack, onCreated }: { onBack: () => void; onCreated: (complaint: ComplaintSummary) => void }) {
  const [form, setFormState] = useState<IntakeValues>(initialValues);
  const formRef = useRef(form);
  const [pendingImports, setPendingImports] = useState<ImportItem[]>([]);
  const [activeImportId, setActiveImportId] = useState<string | null>(null);
  const activeImportIdRef = useRef<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [parsingPdf, setParsingPdf] = useState(false);
  const { upload, isUploading } = useUpload();
  const { user } = useRouteContext({ from: '/_app' });
  const team = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
  const manuallyEdited = useRef(new Set<string>());
  const setForm = (nextOrUpdater: React.SetStateAction<IntakeValues>) => {
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(formRef.current) : nextOrUpdater;
    formRef.current = next;
    setFormState(next);
    const id = activeImportIdRef.current;
    if (id) setPendingImports(items => items.map(item => item.id === id ? { ...item, values: next } : item));
  };
  const lookupSequence = useRef(0);
  const emailLookupSequence = useRef(0);
  const [checkingFacilityEmail, setCheckingFacilityEmail] = useState(false);
  const [locationLookup, setLocationLookup] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const set = <K extends keyof IntakeValues>(key: K, value: IntakeValues[K]) => setForm(current => ({ ...current, [key]: value }));
  const applyLocation = async (point: { latitude: number; longitude: number; address?: string; street?: string; crossStreet?: string; zipCode?: string; facilityName: string; facilityContactPhone: string; facilityWebsite: string; locationType: IntakeValues['locationType'] }) => {
    manuallyEdited.current.delete('locationType');
    manuallyEdited.current.delete('facilityName');
    setForm(current => ({
      ...current, latitude: point.latitude, longitude: point.longitude,
      locationType: point.locationType,
      facilityName: point.facilityName,
      ...(!manuallyEdited.current.has('facilityWebsite') ? { facilityWebsite: point.facilityWebsite } : {}),
      facilityContactEmail: !manuallyEdited.current.has('facilityContactEmail') ? '' : current.facilityContactEmail,
      ...(!manuallyEdited.current.has('address') && point.address ? { address: point.address } : {}),
      ...(!manuallyEdited.current.has('crossStreet') && point.crossStreet !== undefined ? { crossStreet: point.crossStreet } : {}),
      zipCode: !manuallyEdited.current.has('zipCode') && point.zipCode !== undefined ? point.zipCode : current.zipCode,
      ...(!manuallyEdited.current.has('blockLot') ? { blockLot: '' } : {}),
      ...(!manuallyEdited.current.has('censusTract') ? { censusTract: '' } : {}),
      ...(point.facilityContactPhone !== undefined && !manuallyEdited.current.has('facilityContactPhone') ? { facilityContactPhone: point.facilityContactPhone } : {}),
    }));
    const emailSequence = ++emailLookupSequence.current;
    if (point.facilityWebsite && !manuallyEdited.current.has('facilityContactEmail')) {
      setCheckingFacilityEmail(true);
      void lookupBusinessEmail({ data: { website: point.facilityWebsite } })
        .then(({ email }) => {
          if (email && emailSequence === emailLookupSequence.current && !manuallyEdited.current.has('facilityContactEmail')) set('facilityContactEmail', email);
        })
        .catch(() => {})
        .finally(() => { if (emailSequence === emailLookupSequence.current) setCheckingFacilityEmail(false); });
    } else setCheckingFacilityEmail(false);
    const sequence = ++lookupSequence.current;
    setLocationLookup(true);
    setLocationMessage('Looking up cross street, census tract and parcel details…');
    try {
      const [details, cross] = await Promise.all([
        lookupLocationDetails({ data: { latitude: point.latitude, longitude: point.longitude } }),
        lookupCrossStreet({ data: { latitude: point.latitude, longitude: point.longitude, street: point.street || undefined } })
          .catch(() => ({ crossStreet: '', found: false })),
      ]);
      if (sequence !== lookupSequence.current) return;
      setForm(current => ({
        ...current,
        ...(!manuallyEdited.current.has('crossStreet') && cross.crossStreet ? { crossStreet: cross.crossStreet } : {}),
        ...(!manuallyEdited.current.has('blockLot') && details.blockLot ? { blockLot: details.blockLot } : {}),
        ...(!manuallyEdited.current.has('censusTract') && details.censusTract ? { censusTract: details.censusTract } : {}),
      }));
      setLocationMessage(details.blockLot && details.censusTract && cross.crossStreet
        ? 'Cross street, parcel and census details filled. Please verify before saving.'
        : 'Some location details were not found; check or enter them manually.');
    } catch {
      if (sequence === lookupSequence.current) setLocationMessage('City lookup is unavailable right now; you can enter these details manually.');
    } finally {
      if (sequence === lookupSequence.current) setLocationLookup(false);
    }
  };
  const fieldError = (key: keyof IntakeValues) => errors[key] ? <p className="mt-1 text-xs text-destructive">{errors[key]}</p> : null;
  const textField = (key: keyof IntakeValues, label: string, placeholder = '', type = 'text') => (
    <div className="space-y-2" key={key}>
      <Label htmlFor={String(key)}>{label}</Label>
      <Input id={String(key)} type={type} value={String(form[key] ?? '')} placeholder={placeholder} onChange={event => {
        if (['caseNumber', 'address', 'crossStreet', 'unitNumber', 'zipCode', 'facilityName', 'facilityContactPhone', 'facilityContactEmail', 'facilityWebsite', 'blockLot', 'censusTract'].includes(String(key))) manuallyEdited.current.add(String(key));
        set(key, event.target.value as never);
      }} />
      {fieldError(key)}
    </div>
  );
  const selectField = (key: 'locationType' | 'complaintType' | 'methodReceived', label: string, choices: string[]) => (
    <div className="space-y-2" key={key}>
      <Label htmlFor={key}>{label}</Label>
      <select id={key} value={form[key]} onChange={event => { manuallyEdited.current.add(key); set(key, event.target.value); }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Select {label.toLowerCase()}</option>{choices.map(choice => <option key={choice} value={choice}>{choice || 'Not specified'}</option>)}
      </select>
      {fieldError(key)}
    </div>
  );
  const selectImport = (item: ImportItem) => {
    if (item.saved) return;
    lookupSequence.current += 1;
    emailLookupSequence.current += 1;
    setLocationLookup(false);
    setCheckingFacilityEmail(false);
    setLocationMessage('');
    manuallyEdited.current.clear();
    activeImportIdRef.current = item.id;
    setActiveImportId(item.id);
    setForm(item.values);
    setErrors({});
  };
  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files);
    const pdfs = selected.filter(file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (pdfs.length !== selected.length) toast.error('Only PDF files are accepted. Non-PDF files were skipped.');
    if (!pdfs.length) return;
    setParsingPdf(true);
    try {
      const results: (ImportItem | null)[] = await Promise.all(pdfs.map(async (file): Promise<ImportItem | null> => {
        try {
          const safeFile = await redactComplaintPdf(file);
          const saved = await upload(safeFile, file.name);
          const attachment = { ...saved, filename: file.name };
          let parsed: ParsedComplaint | null = null;
          let parseFailed = false;
          try { parsed = await parseComplaintPdf({ data: { url: attachment.url } }); }
          catch { parseFailed = true; }
          const values = initialValues();
          values.sourceDocuments = [attachment];
          if (parsed) for (const key of parsedFields) if (parsed[key]) values[key] = parsed[key];
          return { id: crypto.randomUUID(), filename: file.name, values, parseFailed, saved: false };
        } catch { return null; }
      }));
      const imports = results.filter((item): item is ImportItem => item !== null);
      if (imports.length) {
        setPendingImports(current => [...current, ...imports]);
        if (!activeImportIdRef.current) selectImport(imports[0]);
        toast.success(`${imports.length} PDF${imports.length === 1 ? '' : 's'} added to the review queue.`);
      }
      if (imports.length !== pdfs.length) toast.error('Some PDFs could not be safely redacted or uploaded. Those files were not added to the queue.');
      if (imports.some(item => item.parseFailed)) toast.warning('A redacted PDF was queued, but details could not be read from it. Enter the complaint information manually.');
    } finally { setParsingPdf(false); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const checked = schema.safeParse(form);
    if (!checked.success) {
      const next: Record<string, string> = {};
      checked.error.issues.forEach(issue => { const key = String(issue.path[0] ?? ''); if (key && !next[key]) next[key] = issue.message; });
      setErrors(next);
      toast.error('Check the highlighted fields before saving.');
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const { assignedInspectorId, ...values } = checked.data;
      const created = await createComplaint({ data: { ...values, methodReceived: values.methodReceived || undefined, assignedInspectorId: assignedInspectorId || undefined } });
      const currentImportId = activeImportIdRef.current;
      if (currentImportId) {
        const updatedImports = pendingImports.map(item => item.id === currentImportId ? { ...item, saved: true } : item);
        setPendingImports(updatedImports);
        const nextImport = updatedImports.find(item => !item.saved);
        if (nextImport) {
          toast.success(`Complaint ${created.complaintId} saved. Next: ${nextImport.filename}`);
          selectImport(nextImport);
          return;
        }
        toast.success(`Complaint ${created.complaintId} saved. All queued PDFs have been processed.`);
        activeImportIdRef.current = null;
        setActiveImportId(null);
        manuallyEdited.current.clear();
        setForm(initialValues());
        onCreated(created);
        return;
      }
      toast.success(`Complaint ${created.complaintId} saved.`);
      onCreated(created);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the complaint. Your answers are still here.';
      if (/^Complaint ID .* already used/.test(message)) {
        setErrors(current => ({ ...current, complaintId: message }));
        document.getElementById('complaintId')?.focus();
      }
      toast.error(message);
    }
    finally { setSaving(false); }
  };

  return (
    <div className="mx-auto w-full max-w-4xl pb-12">
      <Button variant="ghost" className="mb-5 -ml-3" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back to reports</Button>
      <div className="mb-7 flex items-start gap-4">
        <div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">New complaint report</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Enter the HHP complaint details for technician review. Complainant identity and contact information are intentionally not collected.</p></div>
      </div>
      <form onSubmit={submit} className="space-y-7 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <section className="space-y-4 rounded-xl border bg-background/70 p-4 sm:p-5">
          <div>
            <div className="flex items-center gap-2"><Upload className="h-4 w-4 text-primary" /><h2 className="font-semibold">Health Space Complaint Form Upload</h2></div>
            <p className="mt-2 text-sm text-muted-foreground">To enter a complaint, start with one of these options:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li><strong className="text-foreground">Upload a complaint form PDF.</strong> The form is redacted and details are filled in for your review.</li>
              <li><strong className="text-foreground">Search Google Maps</strong> for an address or business name.</li>
              <li><strong className="text-foreground">Drop a pin on the map</strong> at an intersection or the exact location.</li>
            </ol>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">Each PDF becomes a separate review-queue item. Review and save each complaint before moving to the next. The queue is cleared when you leave intake.</p>
          </div>
          <label htmlFor="complaintPdfUpload" className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-card px-4 py-6 text-center transition-colors hover:bg-muted/60">
            <Upload className="h-5 w-5 text-primary" /><span className="text-sm font-medium">{isUploading ? 'Uploading redacted PDFs…' : parsingPdf ? 'Redacting and reading PDFs…' : 'Choose complaint PDF files'}</span><span className="text-xs text-muted-foreground">PDF only · Select one or multiple files</span>
          </label>
          <input id="complaintPdfUpload" className="sr-only" type="file" accept="application/pdf,.pdf" multiple disabled={isUploading || parsingPdf} onChange={event => { void uploadFiles(event.target.files); event.currentTarget.value = ''; }} />
          {(isUploading || parsingPdf) && <p aria-live="polite" className="text-xs text-muted-foreground">Preparing and extracting complaint details. Please keep this screen open.</p>}
          {pendingImports.length > 0 && <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Import queue</p><p className="text-xs text-muted-foreground">{pendingImports.filter(item => !item.saved).length} remaining · {pendingImports.filter(item => item.saved).length} saved</p></div><ul className="space-y-2">{pendingImports.map((item, index) => <li key={item.id}><button type="button" disabled={item.saved || parsingPdf} onClick={() => selectImport(item)} className={`flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors ${activeImportId === item.id ? 'border-primary bg-primary/5' : 'bg-card'} disabled:cursor-default`}><Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{index + 1}. {item.filename}</span><span className="block text-xs text-muted-foreground">{item.saved ? 'Complaint created' : item.parseFailed ? 'Could not extract; review manually' : activeImportId === item.id ? 'Currently reviewing' : 'Ready to review'}</span></span>{item.saved && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}</button></li>)}</ul></div>}
        </section>
        <section className="space-y-4 rounded-xl border bg-background/70 p-4 sm:p-5">
          <div className="flex items-center gap-2"><MapPinned className="h-4 w-4 text-primary" /><h2 className="font-semibold">Complaint location</h2></div>
          <LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => { void applyLocation(point); }} />
          <div className="grid gap-4 sm:grid-cols-2">
            {textField('address', 'Location address', 'Street number and name')}
            {textField('locationId', 'Location ID (optional)', 'Existing location ID')}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">{textField('crossStreet', 'Cross street')}{textField('unitNumber', 'Unit number')}{textField('blockLot', 'Block / lot')}{textField('censusTract', 'Census tract')}{textField('zipCode', 'ZIP code', 'e.g., 94103')}</div>
          {(locationLookup || locationMessage) && <p aria-live="polite" className="text-xs text-muted-foreground">{locationLookup ? 'Looking up census tract and parcel details…' : locationMessage}</p>}
        </section>
        <section className="space-y-4">
          <div><h2 className="font-semibold">Facility details <span className="font-normal text-muted-foreground">(optional)</span></h2><p className="mt-1 text-xs text-muted-foreground">Selecting a business fills its name, public phone, and website when available. Permit owner, contact name, and email stay manual.</p></div>
          <div className="grid gap-4 sm:grid-cols-2">{textField('facilityName', 'Business name / facility name')}<div className="space-y-2"><Label htmlFor="facilityWebsite">Business website</Label><Input id="facilityWebsite" type="url" value={form.facilityWebsite} placeholder="https://example.com" onChange={event => { manuallyEdited.current.add('facilityWebsite'); set('facilityWebsite', event.target.value); }} />{safeWebsiteUrl(form.facilityWebsite) && <a href={safeWebsiteUrl(form.facilityWebsite)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"><ExternalLink className="h-3.5 w-3.5" />Open facility website</a>}{fieldError('facilityWebsite')}</div>{textField('facilityOwnership', 'Permit owner')}{textField('facilityContactName', 'Facility contact')}{textField('facilityContactPhone', 'Contact phone', '', 'tel')}{textField('facilityContactEmail', 'Contact email', '', 'email')}</div>
          {checkingFacilityEmail && <p aria-live="polite" className="text-xs text-muted-foreground">Checking the business homepage for a public email…</p>}
        </section>
        <section className="space-y-4 rounded-xl border bg-background/70 p-4 sm:p-5">
          <h2 className="font-semibold">Complaint details</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="complaintId">Complaint ID</Label><div className="flex flex-col gap-2 lg:flex-row"><Input id="complaintId" value={form.complaintId} onChange={event => set('complaintId', event.target.value)} placeholder="e.g. 420151 or 9-112569" autoComplete="off" spellCheck={false} aria-invalid={Boolean(errors.complaintId)} aria-describedby={errors.complaintId ? 'complaintId-error' : undefined} className="min-w-0 flex-1 font-mono text-sm" /><Button type="button" variant="outline" className="shrink-0 self-start lg:self-auto" onClick={() => { set('complaintId', generatedComplaintId()); setErrors(({ complaintId: _cleared, ...rest }) => rest); }}>Generate ID</Button></div>{errors.complaintId && <p id="complaintId-error" className="mt-1 text-xs text-destructive">{errors.complaintId}</p>}</div>
            {textField('caseNumber', '311 Case Number', 'Optional')}
            <div className="space-y-2"><Label>Date complaint received</Label><DatePicker value={toDate(form.dateReceived)} onChange={date => { manuallyEdited.current.add('dateReceived'); set('dateReceived', date ? localDate(date) : ''); }} />{fieldError('dateReceived')}</div>
            {selectField('locationType', 'Location type', ['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other'])}
            {selectField('complaintType', 'Complaint type', ['Rats', 'Mice', 'Other pest'])}
            {selectField('methodReceived', 'Method received (optional)', ['311', 'Phone', 'Email', 'Walk-in', 'Referral'])}
            <div className="space-y-2">
              <Label htmlFor="assignedInspectorId">Assigned inspector</Label>
              <select id="assignedInspectorId" value={form.assignedInspectorId} onChange={event => set('assignedInspectorId', event.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:h-10 sm:text-sm">
                <option value="">Me ({user.name || user.email})</option>
                {(team.data ?? []).filter(member => member.id !== user.id).map(member => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}
              </select>
            </div>
          </div>
        </section>
        <section className="space-y-2"><Label htmlFor="complaintDetails">Complaint narrative</Label><Textarea id="complaintDetails" rows={5} placeholder="Record the complaint description without complainant identity or contact details." value={form.complaintDetails} onChange={event => { manuallyEdited.current.add('complaintDetails'); set('complaintDetails', event.target.value); }} />{fieldError('complaintDetails')}</section>
        <div className="flex flex-col-reverse justify-end gap-3 border-t pt-5 sm:flex-row"><Button type="button" variant="outline" onClick={onBack}>Cancel</Button><Button type="submit" disabled={saving || isUploading || parsingPdf} className="min-w-44">{saving ? 'Saving complaint…' : activeImportId ? `Save complaint · ${pendingImports.filter(item => !item.saved).length} remaining` : 'Save complaint'}</Button></div>
      </form>
    </div>
  );
}
