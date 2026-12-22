import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Crosshair,
  Loader2,
  Paperclip,
  Phone,
  Upload,
  X,
} from 'lucide-react';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import {
  checkDuplicateBaitingRequests,
  createBaitingRequest,
  getMyWorkPhone,
  saveMyWorkPhone,
  updateBaitingRequest,
} from '../lib/baiting.functions';
import { listPestecRecipients } from '../lib/reports.functions';
import { lookupCrossStreet } from '../lib/location.functions';
import { formatDay } from '../lib/dates';
import { SIGN_LEVELS, highestSignLevel, signsMissingLevel } from '../lib/sign-levels';
import { BAITING_PESTS, BAITING_SIGNS } from '../lib/baiting.types';
import type { BaitingPest, BaitingRequestDetail, BaitingSign, DuplicateBaitingMatch } from '../lib/baiting.types';
import { LocationPicker } from './LocationPicker';
import { SignLevelList } from './SignLevelList';
import { Field, MultiChips, ToggleRow, fieldInputClass, fieldTextareaClass } from './field-controls';

const DRAFT_KEY = 'baiting-request-draft:v1';

const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const toDate = (value: string) => (value ? new Date(`${value}T12:00:00`) : undefined);

const isAllowedFile = (file: File) =>
  /\.(doc|docx|pdf|png|jpe?g|gif|webp|heic|mp4|mov|avi|m4v)$/i.test(file.name)
  || file.type === 'application/pdf'
  || file.type.startsWith('image/')
  || file.type.startsWith('video/')
  || file.type === 'application/msword'
  || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const wholeNumber = z
  .string()
  .refine(
    value => value === '' || (/^\d+$/.test(value.trim()) && Number.isInteger(Number(value))),
    'Enter a whole number of zero or more.',
  );

const formSchema = z
  .object({
    locationOfSewer: z.string().trim().min(1, 'Enter the location of the sewer.'),
    crossStreet: z.string().max(300),
    zipCode: z.string().max(20),
    latitude: z.number().finite().nullable(),
    longitude: z.number().finite().nullable(),
    dateActivityObserved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date rodent activity was observed.'),
    complaintIdEntered: z.string().max(60),
    observedRodentActivity: z.array(z.enum(BAITING_SIGNS)).min(1, 'Select at least one observed rodent activity sign.'),
    signLevels: z.record(z.string(), z.enum(SIGN_LEVELS)),
    pestsObserved: z.array(z.enum(BAITING_PESTS)),
    otherActivityNote: z.string().max(1000),
    cockroachesInCatchBasin: z.boolean(),
    mosquitoLarvaeInCatchBasin: z.boolean(),
    treeWellsWithActivity: wholeNumber,
    catchBasinsWithActivity: wholeNumber,
    foodAndGarbageSources: z.string().max(5000),
    harborageSitesObserved: z.string().max(5000),
    additionalInformation: z.string().max(5000),
    photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).max(3),
  })
  .superRefine((value, ctx) => {
    if (signsMissingLevel(value.observedRodentActivity, value.signLevels).length) {
      ctx.addIssue({ code: 'custom', path: ['signLevels'], message: 'Choose a level for each sign.' });
    }
  });

type FormValues = z.infer<typeof formSchema>;

export type BaitingFormPrefill = {
  complaintId?: string;
  location?: string;
  crossStreet?: string;
  zipCode?: string;
};

function initialValues(existing?: BaitingRequestDetail, prefill?: BaitingFormPrefill): FormValues {
  if (existing) {
    return {
      locationOfSewer: existing.locationOfSewer,
      crossStreet: existing.crossStreet,
      zipCode: existing.zipCode,
      latitude: existing.latitude,
      longitude: existing.longitude,
      dateActivityObserved: existing.dateActivityObserved || localDate(),
      complaintIdEntered: existing.complaintId || existing.complaintIdEntered,
      observedRodentActivity: existing.observedRodentActivity.filter((s): s is BaitingSign =>
        (BAITING_SIGNS as readonly string[]).includes(s),
      ),
      signLevels: existing.signLevels,
      pestsObserved: existing.pestsObserved.filter((p): p is BaitingPest =>
        (BAITING_PESTS as readonly string[]).includes(p),
      ),
      otherActivityNote: existing.otherActivityNote,
      cockroachesInCatchBasin: existing.cockroachesInCatchBasin,
      mosquitoLarvaeInCatchBasin: existing.mosquitoLarvaeInCatchBasin,
      treeWellsWithActivity: existing.treeWellsWithActivity !== null ? String(existing.treeWellsWithActivity) : '',
      catchBasinsWithActivity: existing.catchBasinsWithActivity !== null ? String(existing.catchBasinsWithActivity) : '',
      foodAndGarbageSources: existing.foodAndGarbageSources,
      harborageSitesObserved: existing.harborageSitesObserved,
      additionalInformation: existing.additionalInformation,
      photosOrMaps: existing.photosOrMaps.map(file => ({ url: file.url, filename: file.filename })),
    };
  }
  return {
    locationOfSewer: prefill?.location ?? '',
    crossStreet: prefill?.crossStreet ?? '',
    zipCode: prefill?.zipCode ?? '',
    latitude: null,
    longitude: null,
    dateActivityObserved: localDate(),
    complaintIdEntered: prefill?.complaintId ?? '',
    observedRodentActivity: [],
    signLevels: {},
    pestsObserved: ['Rats'],
    otherActivityNote: '',
    cockroachesInCatchBasin: false,
    mosquitoLarvaeInCatchBasin: false,
    treeWellsWithActivity: '',
    catchBasinsWithActivity: '',
    foodAndGarbageSources: '',
    harborageSitesObserved: '',
    additionalInformation: '',
    photosOrMaps: [],
  };
}

export function BaitingRequestForm({
  existing,
  prefill,
  onCancel,
  onSaved,
}: {
  existing?: BaitingRequestDetail;
  prefill?: BaitingFormPrefill;
  onCancel: () => void;
  onSaved: (requestId: string) => void;
}) {
  const isEdit = Boolean(existing);
  const [start] = useState<FormValues>(() => initialValues(existing, prefill));
  const [form, setForm] = useState<FormValues>(start);
  const [locationMode, setLocationMode] = useState<'address' | 'intersection'>(
    existing?.crossStreet ? 'intersection' : 'address',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [restored, setRestored] = useState(isEdit);
  const [duplicates, setDuplicates] = useState<DuplicateBaitingMatch[]>([]);
  const [workPhoneDraft, setWorkPhoneDraft] = useState('');
  const [skippedPhonePrompt, setSkippedPhonePrompt] = useState(false);

  const savedRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const crossLookup = useRef(0);
  const crossEdited = useRef(Boolean(existing?.crossStreet));
  const submissionKeyRef = useRef(crypto.randomUUID());

  const queryClient = useQueryClient();
  const { upload, isUploading } = useUpload();

  const recipientsQuery = useQuery({
    queryKey: ['pestec', 'recipients'],
    queryFn: () => listPestecRecipients(),
    enabled: !isEdit,
  });

  const phoneQuery = useQuery({
    queryKey: ['profile', 'work-phone'],
    queryFn: () => getMyWorkPhone(),
    enabled: !isEdit,
  });

  const savePhoneMutation = useMutation({
    mutationFn: (workPhone: string) => saveMyWorkPhone({ data: { workPhone } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile', 'work-phone'] });
      toast.success('Work phone saved to your profile.');
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'Could not save work phone.'),
  });

  // Restore / persist local phone draft on create so dropped signal or tab reload never loses answers.
  useEffect(() => {
    if (isEdit) return;
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { form?: Partial<FormValues> };
        if (parsed.form && typeof parsed.form === 'object') {
          setForm(current => ({ ...current, ...parsed.form }));
          toast.info('Restored your unsaved baiting request draft on this device.', { id: 'baiting-draft-restored' });
        }
      }
    } catch {
      /* ignore corrupted draft */
    }
    setRestored(true);
  }, [isEdit]);

  useEffect(() => {
    if (isEdit || !restored || savedRef.current) return;
    try {
      if (JSON.stringify(form) === JSON.stringify(start)) {
        window.localStorage.removeItem(DRAFT_KEY);
      } else {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, savedAt: new Date().toISOString() }));
      }
    } catch {
      /* storage unavailable */
    }
  }, [form, isEdit, restored, start]);

  // Debounced non-blocking duplicate warning (~150 ft, same Complaint ID, or same intersection in last 30 days).
  useEffect(() => {
    const hasCoords = form.latitude !== null && form.longitude !== null;
    const hasComplaint = form.complaintIdEntered.trim().length >= 3;
    const hasIntersection = Boolean(form.locationOfSewer.trim() && form.crossStreet.trim());
    if (!hasCoords && !hasComplaint && !hasIntersection) {
      setDuplicates([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void checkDuplicateBaitingRequests({
        data: {
          excludeId: existing?.id,
          latitude: form.latitude,
          longitude: form.longitude,
          complaintId: form.complaintIdEntered.trim() || undefined,
          location: form.locationOfSewer.trim() || undefined,
          crossStreet: form.crossStreet.trim() || undefined,
        },
      })
        .then(matches => {
          if (active) setDuplicates(matches);
        })
        .catch(() => {
          /* non-blocking warning */
        });
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [existing?.id, form.latitude, form.longitude, form.complaintIdEntered, form.locationOfSewer, form.crossStreet]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    setErrors(current => (key in current ? Object.fromEntries(Object.entries(current).filter(([k]) => k !== key)) : current));
  };

  const setSigns = (observedRodentActivity: BaitingSign[], signLevels: FormValues['signLevels']) => {
    setForm(current => ({ ...current, observedRodentActivity, signLevels }));
    const cleared = ['observedRodentActivity', ...(signsMissingLevel(observedRodentActivity, signLevels).length ? [] : ['signLevels'])];
    setErrors(current => Object.fromEntries(Object.entries(current).filter(([k]) => !cleared.includes(k))));
  };

  const locateMe = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      toast.error('This device cannot share its GPS location. Drop a pin on the map instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setForm(current => ({ ...current, latitude: lat, longitude: lng }));
        const seq = ++crossLookup.current;
        if (!crossEdited.current) {
          void lookupCrossStreet({ data: { latitude: lat, longitude: lng } })
            .then(result => {
              if (seq === crossLookup.current && result.crossStreet && !crossEdited.current) {
                set('crossStreet', result.crossStreet);
              }
            })
            .catch(() => {});
        }
        setLocating(false);
      },
      error => {
        setLocating(false);
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission is blocked. Allow it in your browser, or drop a pin on the map.'
            : 'Could not find your location. Drop a pin on the map.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const incoming = Array.from(files);
    if (form.photosOrMaps.length + incoming.length > 3) {
      toast.error('Upload up to 3 files maximum.');
      return;
    }
    const invalid = incoming.find(file => !isAllowedFile(file) || file.size > 10 * 1024 * 1024);
    if (invalid) {
      toast.error(`${invalid.name}: choose a photo, PDF, Word doc, or video up to 10 MB.`);
      return;
    }
    try {
      const uploaded = await Promise.all(
        incoming.map(async file => ({ ...(await upload(file)), filename: file.name })),
      );
      set('photosOrMaps', [...form.photosOrMaps, ...uploaded.map(item => ({ url: item.url, filename: item.filename }))]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not upload those files.');
    }
  };

  const noRecipients = !isEdit && recipientsQuery.isSuccess && (recipientsQuery.data?.length ?? 0) === 0;
  const needsWorkPhonePrompt = !isEdit && phoneQuery.isSuccess && !phoneQuery.data.workPhone && !skippedPhonePrompt;

  const submitForm = async (saveWithoutSending = false) => {
    const parsed = formSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach(issue => {
        const field = issue.path[0];
        if (field && !nextErrors[String(field)]) nextErrors[String(field)] = issue.message;
      });
      setErrors(nextErrors);
      toast.error('Check the highlighted answers before submitting.');
      // Move keyboard focus to the first invalid control so screen readers announce its error immediately.
      requestAnimationFrame(() => {
        const firstAlert = formRef.current?.querySelector('[role="alert"]');
        const fieldBox = firstAlert?.closest('section, div');
        fieldBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusable = fieldBox?.querySelector<HTMLElement>('input, textarea, select, button');
        focusable?.focus({ preventScroll: true });
      });
      return;
    }

    const activityLevel = highestSignLevel(parsed.data.observedRodentActivity, parsed.data.signLevels);
    if (!activityLevel) return;

    setErrors({});
    setSaving(true);
    try {
      if (needsWorkPhonePrompt && workPhoneDraft.trim()) {
        await saveMyWorkPhone({ data: { workPhone: workPhoneDraft.trim() } });
        await queryClient.invalidateQueries({ queryKey: ['profile', 'work-phone'] });
      }

      const v = parsed.data;
      const payload = {
        locationOfSewer: v.locationOfSewer,
        crossStreet: v.crossStreet || undefined,
        zipCode: v.zipCode || undefined,
        latitude: v.latitude,
        longitude: v.longitude,
        dateActivityObserved: v.dateActivityObserved,
        complaintIdEntered: v.complaintIdEntered || undefined,
        observedRodentActivity: v.observedRodentActivity,
        signLevels: v.signLevels,
        pestsObserved: v.pestsObserved,
        otherActivityNote: v.otherActivityNote || undefined,
        cockroachesInCatchBasin: v.cockroachesInCatchBasin,
        mosquitoLarvaeInCatchBasin: v.mosquitoLarvaeInCatchBasin,
        treeWellsWithActivity: v.treeWellsWithActivity === '' ? null : Number(v.treeWellsWithActivity),
        catchBasinsWithActivity: v.catchBasinsWithActivity === '' ? null : Number(v.catchBasinsWithActivity),
        activityLevel,
        foodAndGarbageSources: v.foodAndGarbageSources || undefined,
        harborageSitesObserved: v.harborageSitesObserved || undefined,
        additionalInformation: v.additionalInformation || undefined,
        photosOrMaps: v.photosOrMaps,
      };

      if (isEdit && existing) {
        const result = await updateBaitingRequest({ data: { ...payload, id: existing.id } });
        await queryClient.invalidateQueries({ queryKey: ['baiting'] });
        toast.success(
          result.needsResend
            ? 'Changes saved. Use "Resend updated request" to email Pestec the changes.'
            : 'Baiting request updated.',
        );
        if (result.mosquitoAlertSent) {
          toast.info('Mosquito larvae alert emailed to the Mosquito alerts list.');
        }
        onSaved(existing.id);
        return;
      }

      const result = await createBaitingRequest({
        data: {
          ...payload,
          submissionKey: submissionKeyRef.current,
          saveWithoutSending,
        },
      });
      savedRef.current = true;
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      await queryClient.invalidateQueries({ queryKey: ['baiting'] });
      if (result.linkedComplaintId) {
        await queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', result.linkedComplaintId] });
      }

      if (result.sent) {
        toast.success(`Request ${result.requestNumber} saved and emailed to Pestec.`);
      } else if (result.deliveryReason === 'test_inbox') {
        toast.info(`Request ${result.requestNumber} saved and sent to the test inbox only. Nothing went to Pestec.`);
      } else if (result.deliveryReason === 'saved_only' || result.deliveryReason === 'no_recipient') {
        toast.warning(`Request ${result.requestNumber} saved as Not sent. Add a Pestec recipient in Settings to send.`);
      } else {
        toast.warning(`Request ${result.requestNumber} saved, but the Pestec email did not send. Retry from the request page.`);
      }
      if (result.mosquitoAlertSent) {
        toast.info('Mosquito larvae alert emailed to the Mosquito alerts list.');
      }
      onSaved(result.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the baiting request. Your answers are still here.');
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || isUploading;

  return (
    <div className="mx-auto w-full max-w-3xl pb-12">
      <Button type="button" variant="ghost" className="mb-3 -ml-3 h-11 cursor-pointer" onClick={onCancel}>
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
        {isEdit ? 'Back to request' : 'Back to baiting requests'}
      </Button>

      <header className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          {isEdit ? `Edit ${existing?.requestNumber || 'request'}` : 'Standalone field request'}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {isEdit ? 'Edit Sewer Baiting Request' : 'Sewer Baiting Request'}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {isEdit
            ? 'Updating a request that was already sent to Pestec marks it for resend with an [UPDATED] subject.'
            : 'Complete the 8 field questions below. Your name, sfdph.org email, and work phone are included as the requester.'}
        </p>
      </header>

      {noRecipients && (
        <div
          role="status"
          className="mb-4 flex items-start gap-3 rounded-lg border border-warning-foreground/25 bg-warning p-4 text-sm text-warning-foreground"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">No Pestec email recipients configured</p>
            <p>
              Ask a supervisor to add a Pestec address in{' '}
              <Link to="/settings" className="font-semibold underline underline-offset-2">
                Settings
              </Link>{' '}
              before sending. You can still save this request as &ldquo;Not sent&rdquo; so your field notes are not lost.
            </p>
          </div>
        </div>
      )}

      {duplicates.length > 0 && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-warning-foreground/25 bg-warning p-4 text-sm text-warning-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-semibold">Possible recent duplicate in the last 30 days</p>
              <ul className="space-y-1.5 text-xs">
                {duplicates.slice(0, 3).map(match => (
                  <li key={match.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-background/70 px-2.5 py-1.5 text-foreground">
                    <span>
                      <span className="font-mono font-semibold">{match.requestNumber || 'Request'}</span> ({formatDay(match.dateObserved)}) by {match.requestedByName}: {match.location}
                      {match.reason === 'distance' && match.distanceFeet !== null ? ` (~${match.distanceFeet} ft away)` : ''}
                      {match.reason === 'complaint_id' ? ' (same Complaint ID)' : ''}
                      {match.reason === 'intersection' ? ' (same intersection)' : ''}
                    </span>
                    <Link
                      to="/baiting-requests/$id"
                      params={{ id: match.id }}
                      className="font-medium text-link underline underline-offset-2"
                    >
                      View {match.requestNumber || 'request'}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="text-xs">This warning does not block submission if a new referral is still needed.</p>
            </div>
          </div>
        </div>
      )}

      <form
        ref={formRef}
        onSubmit={event => {
          event.preventDefault();
          void submitForm(noRecipients);
        }}
        noValidate
        className="space-y-6 rounded-xl border bg-card p-5 panel-shadow sm:p-7"
      >
        {/* Question 1 */}
        <Question number="1" title="Location of Sewer" required>
          <div className="inline-flex rounded-md border bg-muted p-1" role="group" aria-label="Location format">
            <button
              type="button"
              aria-pressed={locationMode === 'address'}
              onClick={() => setLocationMode('address')}
              className={`min-h-10 cursor-pointer rounded px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8 ${
                locationMode === 'address' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Street address
            </button>
            <button
              type="button"
              aria-pressed={locationMode === 'intersection'}
              onClick={() => setLocationMode('intersection')}
              className={`min-h-10 cursor-pointer rounded px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8 ${
                locationMode === 'intersection' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Intersection
            </button>
          </div>

          <Field
            label={locationMode === 'intersection' ? 'Primary street' : 'Street address or sewer location'}
            htmlFor="baiting-location"
            error={errors.locationOfSewer}
          >
            <Input
              id="baiting-location"
              required
              aria-invalid={Boolean(errors.locationOfSewer)}
              className={fieldInputClass}
              value={form.locationOfSewer}
              onChange={event => set('locationOfSewer', event.target.value)}
              placeholder={locationMode === 'intersection' ? 'e.g. Mission St' : 'e.g. 1234 Mission St or SE corner'}
            />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={locationMode === 'intersection' ? 'Cross street' : 'Nearest cross street'} htmlFor="baiting-cross-street">
              <Input
                id="baiting-cross-street"
                className={fieldInputClass}
                value={form.crossStreet}
                onChange={event => {
                  crossEdited.current = true;
                  set('crossStreet', event.target.value);
                }}
                placeholder="Auto-filled on map pin drop"
              />
            </Field>
            <Field label="ZIP code" htmlFor="baiting-zip">
              <Input
                id="baiting-zip"
                inputMode="numeric"
                autoComplete="postal-code"
                className={fieldInputClass}
                value={form.zipCode}
                onChange={event => set('zipCode', event.target.value)}
                placeholder="94103"
              />
            </Field>
          </div>

          <LocationPicker
            value={{ latitude: form.latitude, longitude: form.longitude }}
            onChange={point => {
              setForm(current => ({
                ...current,
                latitude: point.latitude,
                longitude: point.longitude,
                locationOfSewer: point.address || current.locationOfSewer,
                zipCode: point.zipCode || current.zipCode,
              }));
              const seq = ++crossLookup.current;
              if (crossEdited.current) return;
              void lookupCrossStreet({
                data: { latitude: point.latitude, longitude: point.longitude, street: point.street || undefined },
              })
                .then(result => {
                  if (seq === crossLookup.current && result.crossStreet && !crossEdited.current) {
                    set('crossStreet', result.crossStreet);
                  }
                })
                .catch(() => {});
            }}
          />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <Button type="button" variant="outline" className="h-11 w-full cursor-pointer sm:w-auto" onClick={locateMe} disabled={locating}>
              {locating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Crosshair className="mr-2 h-4 w-4" aria-hidden="true" />}
              {locating ? 'Finding location...' : 'Use my current location'}
            </Button>
            {form.latitude !== null && form.longitude !== null && (
              <p className="font-mono text-xs text-muted-foreground">
                GPS: {form.latitude.toFixed(6)}, {form.longitude.toFixed(6)}
              </p>
            )}
          </div>
        </Question>

        {/* Question 2 */}
        <Question number="2" title="Date Rodent Activity Was Observed" required>
          <Field label="Date observed" error={errors.dateActivityObserved}>
            <DatePicker
              className="h-11"
              value={toDate(form.dateActivityObserved)}
              onChange={date => set('dateActivityObserved', date ? localDate(date) : '')}
            />
          </Field>
        </Question>

        {/* Question 3 */}
        <Question number="3" title="Complaint ID (if applicable)">
          <Field
            label="Complaint ID"
            htmlFor="baiting-complaint-id"
            hint="If this ID matches an existing complaint it links automatically. If the complaint is created later, it auto-links then."
          >
            <Input
              id="baiting-complaint-id"
              className={fieldInputClass}
              value={form.complaintIdEntered}
              onChange={event => set('complaintIdEntered', event.target.value)}
              placeholder="e.g. 420151 or HHVC-20261222-XXXXXX"
            />
          </Field>
        </Question>

        {/* Question 4 */}
        <Question number="4" title="Observed Rodent Activity" required>
          <Field
            label="Signs observed"
            hint="Tap a sign to add it, then choose its level. Add at least one."
            error={errors.observedRodentActivity}
          >
            <SignLevelList
              options={BAITING_SIGNS}
              signs={form.observedRodentActivity}
              levels={form.signLevels}
              onChange={setSigns}
              showMissing={Boolean(errors.signLevels)}
            />
          </Field>

          {form.observedRodentActivity.includes('Other') && (
            <Field label="Describe other activity" htmlFor="baiting-other-activity">
              <Input
                id="baiting-other-activity"
                className={fieldInputClass}
                value={form.otherActivityNote}
                onChange={event => set('otherActivityNote', event.target.value)}
                placeholder="Describe other observed rodent activity"
              />
            </Field>
          )}

          <Field label="Pests observed" hint="Include cockroaches or other pests if observed at the site.">
            <MultiChips
              name="Pests observed"
              options={BAITING_PESTS}
              value={form.pestsObserved}
              onChange={next => set('pestsObserved', next)}
            />
          </Field>

          <div className="space-y-2.5">
            <p className="text-sm font-semibold">Catch basin observations</p>
            <ToggleRow
              id="baiting-catch-basin-roaches"
              checked={form.cockroachesInCatchBasin}
              onChange={checked => {
                set('cockroachesInCatchBasin', checked);
                if (checked && !form.pestsObserved.includes('Cockroaches')) {
                  set('pestsObserved', [...form.pestsObserved, 'Cockroaches']);
                }
              }}
              label="Cockroaches observed in catch basin"
              description="Flags catch-basin cockroaches for Pestec and adds Cockroaches to pests observed."
            />
            <ToggleRow
              id="baiting-catch-basin-mosquitoes"
              checked={form.mosquitoLarvaeInCatchBasin}
              onChange={checked => {
                set('mosquitoLarvaeInCatchBasin', checked);
                if (checked && !form.pestsObserved.includes('Other pest')) {
                  set('pestsObserved', [...form.pestsObserved, 'Other pest']);
                }
              }}
              label="Mosquito larvae observed in catch basin"
              description="Includes mosquito larvae on the request and emails the Mosquito alerts list in Settings."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Tree wells with activity" htmlFor="baiting-tree-wells" error={errors.treeWellsWithActivity}>
              <Input
                id="baiting-tree-wells"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-invalid={Boolean(errors.treeWellsWithActivity)}
                className={fieldInputClass}
                value={form.treeWellsWithActivity}
                onChange={event => set('treeWellsWithActivity', event.target.value)}
                placeholder="Optional"
              />
            </Field>
            <Field label="Catch basins with activity" htmlFor="baiting-catch-basins" error={errors.catchBasinsWithActivity}>
              <Input
                id="baiting-catch-basins"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-invalid={Boolean(errors.catchBasinsWithActivity)}
                className={fieldInputClass}
                value={form.catchBasinsWithActivity}
                onChange={event => set('catchBasinsWithActivity', event.target.value)}
                placeholder="Optional"
              />
            </Field>
          </div>
        </Question>

        {/* Question 5 */}
        <Question number="5" title="Food and Garbage Sources">
          <Field
            label="Food and garbage sources"
            htmlFor="baiting-food-garbage"
            hint="Include location, and business or restaurant name if any."
          >
            <Textarea
              id="baiting-food-garbage"
              rows={3}
              className={fieldTextareaClass}
              value={form.foodAndGarbageSources}
              onChange={event => set('foodAndGarbageSources', event.target.value)}
            />
          </Field>
        </Question>

        {/* Question 6 */}
        <Question number="6" title="Harborage Sites Observed">
          <Field
            label="Harborage sites observed"
            htmlFor="baiting-harborage"
            hint="e.g. clutter, overgrown vegetation, planter boxes, tree wells with burrows."
          >
            <Textarea
              id="baiting-harborage"
              rows={3}
              className={fieldTextareaClass}
              value={form.harborageSitesObserved}
              onChange={event => set('harborageSitesObserved', event.target.value)}
            />
          </Field>
        </Question>

        {/* Question 7 */}
        <Question number="7" title="Additional Information">
          <Field
            label="Additional information"
            htmlFor="baiting-additional"
            hint="Shared with Pestec. Include side of street, traffic or access notes, or catch basin details. Don't include complainant names or contact details."
          >
            <Textarea
              id="baiting-additional"
              rows={3}
              className={fieldTextareaClass}
              value={form.additionalInformation}
              onChange={event => set('additionalInformation', event.target.value)}
            />
          </Field>
        </Question>

        {/* Question 8 */}
        <Question number="8" title="Upload Photos or Maps">
          <p className="text-xs text-muted-foreground">
            Up to 3 files (photos, PDFs, Word docs, or videos, 10 MB each). Avoid photos showing complainant names, unit numbers, or private info.
          </p>
          <label
            htmlFor="baiting-photos"
            className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/40 px-4 py-4 text-sm font-medium transition hover:bg-muted"
          >
            {isUploading ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
            {isUploading ? 'Uploading...' : form.photosOrMaps.length >= 3 ? 'Maximum 3 files attached' : 'Choose photos or maps'}
          </label>
          <input
            id="baiting-photos"
            type="file"
            multiple
            accept=".doc,.docx,.pdf,image/*,video/*"
            disabled={isUploading || form.photosOrMaps.length >= 3}
            className="sr-only"
            onChange={event => {
              void handleFiles(event.target.files);
              event.currentTarget.value = '';
            }}
          />
          {form.photosOrMaps.length > 0 && (
            <ul className="space-y-2">
              {form.photosOrMaps.map((file, index) => (
                <li key={`${file.url}-${index}`} className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                  <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{file.filename}</span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-11 w-11 shrink-0 cursor-pointer sm:h-8 sm:w-8"
                    aria-label={`Remove ${file.filename}`}
                    onClick={() => set('photosOrMaps', form.photosOrMaps.filter((_, i) => i !== index))}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Question>

        {needsWorkPhonePrompt && (
          <section className="rounded-lg border bg-secondary/50 p-4">
            <div className="flex items-start gap-2.5">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-sm font-semibold text-foreground">Add your work phone once</p>
                <p className="text-xs text-muted-foreground">
                  Pestec crews may call if they cannot locate a manhole or catch basin. Saving it here updates Settings &gt; My profile.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    type="tel"
                    autoComplete="tel"
                    className={`${fieldInputClass} sm:max-w-xs`}
                    value={workPhoneDraft}
                    onChange={event => setWorkPhoneDraft(event.target.value)}
                    placeholder="(415) 555-0100"
                    aria-label="Work phone number"
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-11 cursor-pointer sm:h-9"
                      disabled={!workPhoneDraft.trim() || savePhoneMutation.isPending}
                      onClick={() => savePhoneMutation.mutate(workPhoneDraft)}
                    >
                      {savePhoneMutation.isPending ? 'Saving...' : 'Save phone'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-11 cursor-pointer sm:h-9"
                      onClick={() => setSkippedPhonePrompt(true)}
                    >
                      Skip for now
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        <div className="border-t pt-4 sm:hidden">
          <Button type="button" variant="outline" className="h-11 w-full cursor-pointer" onClick={onCancel}>
            Cancel
          </Button>
        </div>

        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 rounded-b-xl border-t bg-card/95 px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:m-0 sm:flex sm:justify-end sm:gap-3 sm:rounded-none sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4 sm:backdrop-blur-none">
          <Button type="button" variant="outline" className="hidden cursor-pointer sm:inline-flex" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy} className="h-12 w-full cursor-pointer text-base sm:h-10 sm:w-auto sm:min-w-52 sm:text-sm">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="mr-2 h-4 w-4" aria-hidden="true" />}
            {saving
              ? 'Saving...'
              : isUploading
                ? 'Uploading files...'
                : isEdit
                  ? 'Save changes'
                  : noRecipients
                    ? 'Save without sending'
                    : 'Submit & email Pestec'}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Question({
  number,
  title,
  required,
  children,
}: {
  number: string;
  title: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 border-b pb-5 last:border-0 last:pb-0">
      <div className="flex items-start gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
          {number}
        </span>
        <h2 className="pt-0.5 text-base font-semibold text-foreground">
          {title}
          {required && (
            <span className="ml-1 text-destructive" aria-label="required">
              *
            </span>
          )}
        </h2>
      </div>
      <div className="space-y-3 sm:pl-10">{children}</div>
    </section>
  );
}
