import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { z } from 'zod';
import { ArrowLeft, ChevronDown, ExternalLink, MapPinned, Upload } from 'lucide-react';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { DatePicker } from '@project/components/ui/date-picker';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@project/components/ui/collapsible';
import { Input } from '@project/components/ui/input';
import { Progress } from '@project/components/ui/progress';
import { TextField } from '@project/components/ui/text-field';
import { Textarea } from '@project/components/ui/textarea';
import { toast } from 'sonner';
import { isOfflineOrNetworkError } from '../lib/offline-queue';
import { createComplaint, listTechnicians } from '../lib/reports.functions';
import { lookupBusinessEmail, lookupCrossStreet, lookupLocationDetails } from '../lib/location.functions';
import type { ComplaintSummary, AttachmentRef } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';
import { BatchPdfIntakeQueue } from './BatchPdfIntakeQueue';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';

type IntakeValues = {
  complaintId: string; caseNumber: string; dateReceived: string; locationType: string; complaintType: string;
  methodReceived: string; address: string; locationId: string; crossStreet: string; unitNumber: string; blockLot: string;
  zipCode: string; censusTract: string; latitude?: number; longitude?: number; facilityName: string; facilityWebsite: string; facilityOwnership: string;
  facilityContactName: string; facilityContactPhone: string; facilityContactEmail: string; complaintDetails: string;
  sourceDocuments: AttachmentRef[];
  /** Empty means the person creating the complaint (spec 4.2: required, defaults to the creator). */
  assignedInspectorId: string;
};
const localDate = (date?: Date) => date
  ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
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
const initialValues = (today = localDate()): IntakeValues => ({
  complaintId: '', caseNumber: '', dateReceived: today, locationType: '', complaintType: '', methodReceived: '',
  address: '', locationId: '', crossStreet: '', unitNumber: '', blockLot: '', zipCode: '', censusTract: '', facilityName: '', facilityWebsite: '', facilityOwnership: '',
  facilityContactName: '', facilityContactPhone: '', facilityContactEmail: '', complaintDetails: '', sourceDocuments: [], assignedInspectorId: '',
});

/** The fields the schema refuses when empty, in the order they appear on the form. */
const REQUIRED_FIELDS: ReadonlyArray<keyof IntakeValues> = ['complaintId', 'dateReceived', 'address', 'locationType', 'complaintDetails'];
const BUSINESS_FIELDS: ReadonlyArray<keyof IntakeValues> = ['facilityWebsite', 'facilityContactEmail'];
const controlSize = 'min-h-tap rounded bg-surface font-body text-base sm:text-body-sm';
const selectClass = `${controlSize} w-full border border-input px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;

export function ComplaintIntake({ initialDate, onBack, onCreated, onComplaintsCreated }: { initialDate: string; onBack: () => void; onCreated: (complaint: ComplaintSummary) => void; onComplaintsCreated: (count: number) => void }) {
  const bar = useToastClearance();
  const [mode, setMode] = useState<'picker' | 'manual' | 'batch'>('picker');
  const [initialBatchFiles, setInitialBatchFiles] = useState<File[] | null>(null);
  const [confirmLeaveBatch, setConfirmLeaveBatch] = useState(false);
  const [leaveBatchToComplaints, setLeaveBatchToComplaints] = useState(false);

  const [form, setFormState] = useState<IntakeValues>(() => initialValues(initialDate));
  const formRef = useRef(form);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  /** Why the last save failed. Stays beside Save until the next try, because the message on screen goes away. */
  const [failed, setFailed] = useState('');
  const [businessOpen, setBusinessOpen] = useState(false);
  const { user } = useRouteContext({ from: '/_app' });
  const team = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians(), staleTime: 30_000 });
  const manuallyEdited = useRef(new Set<string>());
  const setForm = (nextOrUpdater: React.SetStateAction<IntakeValues>) => {
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(formRef.current) : nextOrUpdater;
    const before = formRef.current;
    formRef.current = next;
    setFormState(next);
    // An error goes away once its answer changes, whether it was typed or filled in from the map.
    setErrors(current => Object.fromEntries(Object.entries(current).filter(([key]) => next[key as keyof IntakeValues] === before[key as keyof IntakeValues])));
  };
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [blank] = useState(() => JSON.stringify(form));
  const leave = () => { if (JSON.stringify(formRef.current) === blank) onBack(); else setConfirmDiscard(true); };
  const discardDialog = (
    <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-headline text-headline-sm">Discard this complaint?</AlertDialogTitle>
          <AlertDialogDescription className="font-body text-body-sm">It hasn’t been saved. What you entered will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-tap rounded font-label text-label-md">Keep editing</AlertDialogCancel>
          <AlertDialogAction className="min-h-tap rounded font-label text-label-md" onClick={onBack}>Discard</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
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
  const textField = (key: keyof IntakeValues, label: string, placeholder = '', type = 'text') => (
    <TextField key={key} label={label} htmlFor={String(key)} required={REQUIRED_FIELDS.includes(key)} error={errors[key]}>
      <Input id={String(key)} type={type} className={controlSize} aria-required={REQUIRED_FIELDS.includes(key)} value={String(form[key] ?? '')} placeholder={placeholder} onChange={event => {
        if (['caseNumber', 'address', 'crossStreet', 'unitNumber', 'zipCode', 'facilityName', 'facilityContactPhone', 'facilityContactEmail', 'facilityWebsite', 'blockLot', 'censusTract'].includes(String(key))) manuallyEdited.current.add(String(key));
        set(key, event.target.value as never);
      }} />
    </TextField>
  );
  const selectField = (key: 'locationType' | 'complaintType' | 'methodReceived', label: string, choices: string[]) => (
    <TextField key={key} label={label} htmlFor={key} required={REQUIRED_FIELDS.includes(key)} error={errors[key]}>
      <select id={key} aria-required={REQUIRED_FIELDS.includes(key)} value={form[key]} onChange={event => { manuallyEdited.current.add(key); set(key, event.target.value); }} className={selectClass}>
        <option value="">Select {label.toLowerCase()}</option>{choices.map(choice => <option key={choice} value={choice}>{choice || 'Not specified'}</option>)}
      </select>
    </TextField>
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFailed('');
    const checked = schema.safeParse(form);
    if (!checked.success) {
      const next: Record<string, string> = {};
      checked.error.issues.forEach(issue => { const key = String(issue.path[0] ?? ''); if (key && !next[key]) next[key] = issue.message; });
      // Open the folded section first, so its fields exist when focus moves to the first problem.
      flushSync(() => {
        setErrors(next);
        if (BUSINESS_FIELDS.some(key => next[key])) setBusinessOpen(true);
      });
      const firstProblem = [...REQUIRED_FIELDS, ...BUSINESS_FIELDS].find(key => next[key]);
      if (firstProblem) document.getElementById(firstProblem)?.focus();
      toast.error('Check the highlighted fields before saving.');
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const { assignedInspectorId, ...values } = checked.data;
      const created = await createComplaint({ data: { ...values, methodReceived: values.methodReceived || undefined, assignedInspectorId: assignedInspectorId || undefined } });
      toast.success(`Complaint ${created.complaintId} saved.`);
      onCreated(created);
    } catch (error) {
      // The reply can get lost after the server has saved, so this can't say it wasn't saved.
      const lost = isOfflineOrNetworkError(error, navigator.onLine);
      const message = lost ? 'Could not reach the server. Check your signal and try again.' : error instanceof Error ? error.message : 'Something went wrong. Try again.';
      setFailed(lost ? `This may not be saved. ${message} If it says the Complaint ID is already used, look it up in Complaints: it may have saved the first time.` : `Not saved. ${message}`);
      if (/^Complaint ID .* already used/.test(message)) {
        setErrors(current => ({ ...current, complaintId: message }));
        document.getElementById('complaintId')?.focus();
      }
      toast.error(message);
    }
    finally { setSaving(false); }
  };

  const failedLine = failed && <p className="w-full font-body text-body-sm font-medium text-destructive sm:text-right">{failed} Your answers are still here, so keep this page open.</p>;

  if (mode === 'picker') {
    return (
      <div className="mx-auto w-full max-w-4xl pb-12">
        <Button variant="ghost" className="mb-5 -ml-3 min-h-tap font-label text-label-md" onClick={leave}><ArrowLeft className="mr-2 h-4 w-4" />Back to complaints</Button>
        {discardDialog}
        <div className="mb-7 flex items-start gap-4">
          <div><h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">New complaint report</h1><p className="mt-2 max-w-2xl font-body text-body-sm text-muted-foreground">Choose how you want to enter the HHP complaint details.</p></div>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <button type="button" onClick={() => setMode('manual')} className="flex flex-col items-center justify-center gap-3 rounded-lg border bg-surface p-8 text-center shadow-sm transition-colors hover:bg-muted/50">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <MapPinned className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-headline text-headline-sm text-foreground">Manual entry</h2>
              <p className="mt-1 font-body text-body-sm text-muted-foreground">Type a new complaint directly or search for the location using Google Maps.</p>
            </div>
          </button>
          
          <div className="relative flex flex-col items-center justify-center gap-3 rounded-lg border bg-surface p-8 text-center shadow-sm transition-colors focus-within:bg-muted/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 hover:bg-muted/50">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Upload className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-headline text-headline-sm text-foreground">Import from PDF / camera</h2>
              <p className="mt-1 font-body text-body-sm text-muted-foreground">Upload complaint forms or take photos. You check that the complainant’s details are covered before anything uploads.</p>
            </div>
            <PlainTooltip label="Upload PDFs or photos">
              <input
                type="file"
                aria-label="Import from PDF / camera"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp"
                multiple
                onChange={event => {
                  if (event.target.files?.length) {
                    setInitialBatchFiles(Array.from(event.target.files));
                    setMode('batch');
                  }
                  event.currentTarget.value = '';
                }}
              />
            </PlainTooltip>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'batch') {
    return (
      <div className="mx-auto w-full max-w-[1440px] pb-12">
        <Button variant="ghost" className="mb-5 -ml-3 min-h-tap font-label text-label-md" onClick={() => {
          setLeaveBatchToComplaints(false);
          setConfirmLeaveBatch(true);
        }}>
          <ArrowLeft className="mr-2 h-4 w-4" />Back to options
        </Button>
        <BatchPdfIntakeQueue
          staff={team.data ?? []}
          currentUser={user}
          initialFiles={initialBatchFiles}
          onInitialFilesConsumed={() => setInitialBatchFiles(null)}
          onComplaintsCreated={onComplaintsCreated}
          onBack={unfinished => {
            if (!unfinished) {
              onBack();
              return;
            }
            setLeaveBatchToComplaints(true);
            setConfirmLeaveBatch(true);
          }}
        />
        <AlertDialog open={confirmLeaveBatch} onOpenChange={setConfirmLeaveBatch}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="font-headline text-headline-sm">Leave this batch?</AlertDialogTitle>
              <AlertDialogDescription className="font-body text-body-sm">Any files that haven’t been created as complaints will be discarded.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-tap rounded font-label text-label-md">Keep reviewing</AlertDialogCancel>
              <AlertDialogAction className="min-h-tap rounded font-label text-label-md" onClick={() => {
                setInitialBatchFiles(null);
                if (leaveBatchToComplaints) onBack();
                else setMode('picker');
              }}>Leave batch</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  const requiredDone = REQUIRED_FIELDS.filter(key => String(form[key] ?? '').trim()).length;

  return (
    <div className="mx-auto w-full max-w-4xl sm:pb-12">
      <Button variant="ghost" className="mb-5 -ml-3 min-h-tap font-label text-label-md" onClick={() => setMode('picker')}><ArrowLeft className="mr-2 h-4 w-4" />Back to options</Button>
      <div className="mb-7 flex items-start gap-4">
        <div><h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Manual complaint entry</h1><p className="mt-2 max-w-2xl font-body text-body-sm text-muted-foreground">Enter the complaint details for technician review. Complainant identity and contact information are intentionally not collected.</p></div>
      </div>
      <form onSubmit={submit} className="space-y-7 rounded-lg border bg-surface p-5 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <p className="font-body text-body-sm text-muted-foreground">Fields marked <span className="font-semibold text-destructive">*</span> are required.</p>
          <div className="w-full space-y-xs sm:w-56">
            <p id="required-progress" className="font-label text-label-md tabular-nums">{requiredDone} of {REQUIRED_FIELDS.length} required fields filled in</p>
            <Progress value={(requiredDone / REQUIRED_FIELDS.length) * 100} aria-labelledby="required-progress" />
          </div>
        </div>
        <section className="space-y-4 rounded-lg border bg-background/70 p-4 sm:p-5">
          <h2 className="font-headline text-headline-sm">Complaint details</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label="Complaint ID" htmlFor="complaintId" required error={errors.complaintId}>
              <div className="flex flex-col gap-2 lg:flex-row">
                <Input id="complaintId" value={form.complaintId} onChange={event => set('complaintId', event.target.value)} placeholder="e.g. 420151 or 9-112569" autoComplete="off" spellCheck={false} aria-required className={`min-w-0 font-mono text-mono-sm tabular-nums lg:flex-1 ${controlSize}`} />
                <div className="flex items-center gap-1.5 self-start lg:self-auto">
                  <Button type="button" variant="outline" className="min-h-tap shrink-0 font-label text-label-md" onClick={() => { set('complaintId', generatedComplaintId()); }}>Generate ID</Button>
                  <RichTooltip
                    title="When to use Generate ID"
                    description="Use the HHP/311 complaint ID when you have one. For walk-ins without an ID, tap Generate ID to create a unique HHVC reference."
                    label="About Generate ID"
                  />
                </div>
              </div>
            </TextField>
            <TextField label="Date complaint received" htmlFor="dateReceived" required error={errors.dateReceived}>
              <DatePicker id="dateReceived" aria-required className="min-h-tap rounded bg-surface" value={toDate(form.dateReceived)} onChange={date => { manuallyEdited.current.add('dateReceived'); set('dateReceived', date ? localDate(date) : ''); }} />
            </TextField>
            {selectField('complaintType', 'Complaint type', ['Rats', 'Mice', 'Other pest'])}
            {selectField('methodReceived', 'Method received', ['311', 'Phone', 'Email', 'Walk-in', 'Referral'])}
            {textField('caseNumber', '311 Case Number')}
            <TextField label="Assigned inspector" htmlFor="assignedInspectorId">
              <select id="assignedInspectorId" value={form.assignedInspectorId} onChange={event => set('assignedInspectorId', event.target.value)} className={selectClass}>
                <option value="">Me ({user.name || user.email})</option>
                {(team.data ?? []).filter(member => member.id !== user.id).map(member => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}
              </select>
            </TextField>
          </div>
        </section>
        <section className="space-y-4 rounded-lg border bg-background/70 p-4 sm:p-5">
          <div className="flex items-center gap-2"><MapPinned className="h-4 w-4 text-primary" aria-hidden="true" /><h2 className="font-headline text-headline-sm">Complaint location</h2></div>
          <LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => { void applyLocation(point); }} />
          <div className="grid gap-4 sm:grid-cols-2">
            {textField('address', 'Location address', 'Street number and name')}
            {/* After the map, because picking a place fills it in. */}
            {selectField('locationType', 'Location type', ['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other'])}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">{textField('crossStreet', 'Cross street')}{textField('unitNumber', 'Unit number')}{textField('zipCode', 'ZIP code', 'e.g., 94103')}{textField('locationId', 'Location ID', 'Existing location ID')}{textField('blockLot', 'Block / lot')}{textField('censusTract', 'Census tract')}</div>
          {(locationLookup || locationMessage) && <p aria-live="polite" className="font-body text-body-sm text-muted-foreground">{locationLookup ? 'Looking up census tract and parcel details…' : locationMessage}</p>}
        </section>
        <section>
          <TextField label="Complaint narrative" htmlFor="complaintDetails" required error={errors.complaintDetails}>
            <Textarea id="complaintDetails" rows={5} aria-required className="rounded bg-surface font-body text-base sm:text-body-sm" placeholder="Record the complaint description without complainant identity or contact details." value={form.complaintDetails} onChange={event => { manuallyEdited.current.add('complaintDetails'); set('complaintDetails', event.target.value); }} />
          </TextField>
        </section>
        <Collapsible open={businessOpen} onOpenChange={setBusinessOpen} asChild>
          <section className="rounded-lg border bg-background/70">
            <CollapsibleTrigger className="flex min-h-tap w-full items-center gap-3 rounded-lg px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block font-headline text-headline-sm">Business details <span className="font-body text-body-sm font-normal text-muted-foreground">(optional)</span></span>
                {!businessOpen && form.facilityName && <span className="block truncate font-body text-body-sm text-muted-foreground">{form.facilityName}</span>}
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${businessOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
              <p className="font-body text-body-sm text-muted-foreground">Selecting a business on the map fills its name, public phone, and website when available. Permit owner, contact name, and email stay manual.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {textField('facilityName', 'Business name / facility name')}
                <div className="space-y-2">
                  {textField('facilityWebsite', 'Business website', 'https://example.com', 'url')}
                  {safeWebsiteUrl(form.facilityWebsite) && <a href={safeWebsiteUrl(form.facilityWebsite)} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center gap-1 font-label text-label-md text-primary underline-offset-4 hover:underline sm:min-h-0"><ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />Open facility website</a>}
                </div>
                {textField('facilityOwnership', 'Permit owner')}{textField('facilityContactName', 'Facility contact')}{textField('facilityContactPhone', 'Contact phone', '', 'tel')}{textField('facilityContactEmail', 'Contact email', '', 'email')}
              </div>
              {checkingFacilityEmail && <p aria-live="polite" className="font-body text-body-sm text-muted-foreground">Checking the business homepage for a public email…</p>}
            </CollapsibleContent>
          </section>
        </Collapsible>
        <div className="hidden flex-wrap items-center justify-end gap-3 border-t pt-5 sm:flex">{failedLine}<Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={leave}>Cancel</Button><Button type="submit" disabled={saving} className="min-h-tap min-w-44 font-label text-label-md">{saving ? 'Saving complaint…' : 'Save complaint'}</Button></div>
        <div ref={bar} className="fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-30 flex flex-wrap items-center gap-3 border-t border-border bg-surface px-lg pt-sm pb-[calc(0.5rem_+_max(0px,env(safe-area-inset-bottom)_-_var(--bottom-nav-h,0px)))] sm:hidden">{failedLine}<Button type="button" variant="outline" className="min-h-tap flex-1 font-label text-label-md" onClick={leave}>Cancel</Button><Button type="submit" disabled={saving} className="min-h-tap flex-1 font-label text-label-md">{saving ? 'Saving complaint…' : 'Save complaint'}</Button></div>
      </form>
      {discardDialog}
    </div>
  );
}

