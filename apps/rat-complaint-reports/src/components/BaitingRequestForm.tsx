import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Crosshair,
  Loader2,
  Paperclip,
  Upload,
  X,
} from 'lucide-react';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { DatePicker } from '@project/components/ui/date-picker';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { checkDuplicateBaitingRequests, updateBaitingRequest } from '../lib/baiting.functions';
import { lookupCrossStreet } from '../lib/location.functions';
import { formatDay } from '../lib/dates';
import { placeChanged, treatmentPointLabel } from '../lib/locations';
import { AREA_FEET, DEFAULT_AREA_REQUEST_FEET } from '../lib/source-request';
import { SIGN_LEVELS, highestSignLevel, signsMissingLevel } from '../lib/sign-levels';
import { BAITING_PESTS, BAITING_SIGNS } from '../lib/baiting.types';
import type { BaitingPest, BaitingRequestDetail, BaitingSign, DuplicateBaitingMatch } from '../lib/baiting.types';
import { LocationPicker } from './LocationPicker';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import { SignLevelList } from './SignLevelList';
import { useUnsavedChanges } from './UnsavedChanges';
import { Field, MultiChips, ToggleRow, fieldInputClass, fieldTextareaClass, nativeSelectClass } from './field-controls';
import { scrollBehavior } from '../lib/motion';
import { segmentClass, segmentGroupClass } from '@project/components/lib/choice-styles';
import { PickedCheck } from '@project/components/ui/picked-check';

const localDate = (date?: Date) => date
  ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());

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
    observedRodentActivity: z.array(z.enum(BAITING_SIGNS)),
    signLevels: z.record(z.string(), z.enum(SIGN_LEVELS)),
    pestsObserved: z.array(z.enum(BAITING_PESTS)),
    otherActivityNote: z.string().max(1000),
    cockroachesInCatchBasin: z.boolean(),
    treeWellsWithActivity: wholeNumber,
    catchBasinsWithActivity: wholeNumber,
    foodAndGarbageSources: z.string().max(5000),
    harborageSitesObserved: z.string().max(5000),
    additionalInformation: z.string().max(5000),
    photosOrMaps: z.array(z.object({ url: z.string().url(), filename: z.string().min(1) })).max(3),
    exactSpot: z.string().max(320),
    areaFeet: z.number(),
  })
  .superRefine((value, ctx) => {
    if (signsMissingLevel(value.observedRodentActivity, value.signLevels).length) {
      ctx.addIssue({ code: 'custom', path: ['signLevels'], message: 'Choose a level for each sign.' });
    }
  });

type FormValues = z.infer<typeof formSchema>;

function initialValues(existing: BaitingRequestDetail): FormValues {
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
    treeWellsWithActivity: existing.treeWellsWithActivity !== null ? String(existing.treeWellsWithActivity) : '',
    catchBasinsWithActivity: existing.catchBasinsWithActivity !== null ? String(existing.catchBasinsWithActivity) : '',
    foodAndGarbageSources: existing.foodAndGarbageSources,
    harborageSitesObserved: existing.harborageSitesObserved,
    additionalInformation: existing.additionalInformation,
    photosOrMaps: existing.photosOrMaps.map(file => ({ url: file.url, filename: file.filename })),
    exactSpot: existing.exactSpot,
    areaFeet: existing.areaFeet ?? DEFAULT_AREA_REQUEST_FEET,
  };
}

export function BaitingRequestForm({
  existing,
  onCancel,
  onSaved,
}: {
  existing: BaitingRequestDetail;
  onCancel: () => void;
  onSaved: (requestId: string) => void;
}) {
  const bar = useToastClearance();
  const [form, setForm] = useState<FormValues>(() => initialValues(existing));
  const [locationMode, setLocationMode] = useState<'address' | 'intersection'>(
    existing.crossStreet ? 'intersection' : 'address',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateBaitingMatch[]>([]);

  // What Pestec treats is one place someone put on the map, or an area to search. Requests from logged activity have neither.
  const isArea = existing.sourceType === 'Area';
  const needsSpot = Boolean(existing.sourceType) && !isArea;

  const formRef = useRef<HTMLFormElement>(null);
  const crossLookup = useRef(0);
  const crossEdited = useRef(Boolean(existing.crossStreet));

  const queryClient = useQueryClient();
  const { upload, isUploading } = useUpload();
  const [opened] = useState(() => JSON.stringify(form));
  const [dateHalfTyped, setDateHalfTyped] = useState(false);
  const { cancel, saved, dialog } = useUnsavedChanges(isUploading || dateHalfTyped || JSON.stringify(form) !== opened, onCancel);

  // Debounced non-blocking duplicate warning (~500 ft, same Complaint ID, or same intersection in last 30 days).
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
          excludeId: existing.id,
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
  }, [existing.id, form.latitude, form.longitude, form.complaintIdEntered, form.locationOfSewer, form.crossStreet]);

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
      // From the list as it is now: a file removed while these were uploading stays removed.
      setForm(current => ({ ...current, photosOrMaps: [...current.photosOrMaps, ...uploaded.map(item => ({ url: item.url, filename: item.filename }))].slice(0, 3) }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not upload those files.');
    }
  };

  const submitForm = async () => {
    // The date box keeps text it can't read and says so, while the form still holds the date from before.
    const dateBox = document.querySelector<HTMLInputElement>('#baiting-date-observed:invalid');
    if (dateBox) {
      toast.error(dateBox.validationMessage);
      dateBox.focus();
      return;
    }
    const parsed = formSchema.safeParse(form);
    const noSpot = needsSpot && !form.exactSpot.trim();
    if (!parsed.success || noSpot) {
      const nextErrors: Record<string, string> = noSpot ? { exactSpot: 'Say where exactly, such as "NW corner".' } : {};
      parsed.error?.issues.forEach(issue => {
        const field = issue.path[0];
        if (field && !nextErrors[String(field)]) nextErrors[String(field)] = issue.message;
      });
      setErrors(nextErrors);
      toast.error('Check the highlighted answers before submitting.');
      // Move keyboard focus to the first invalid control so screen readers announce its error immediately.
      requestAnimationFrame(() => {
        const firstAlert = formRef.current?.querySelector('[role="alert"]');
        const fieldBox = firstAlert?.closest('section, div');
        fieldBox?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
        const focusable = fieldBox?.querySelector<HTMLElement>('input, textarea, select, button');
        focusable?.focus({ preventScroll: true });
      });
      return;
    }

    // Without signs the level was chosen by the supervisor, so keep it.
    const chosenLevel = parsed.data.observedRodentActivity.length || existing.observedRodentActivity.length ? null : SIGN_LEVELS.find(level => level === existing.activityLevel);
    const activityLevel = highestSignLevel(parsed.data.observedRodentActivity, parsed.data.signLevels) ?? chosenLevel ?? null;

    setErrors({});
    setSaving(true);
    try {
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
        treeWellsWithActivity: v.treeWellsWithActivity === '' ? null : Number(v.treeWellsWithActivity),
        catchBasinsWithActivity: v.catchBasinsWithActivity === '' ? null : Number(v.catchBasinsWithActivity),
        activityLevel,
        foodAndGarbageSources: v.foodAndGarbageSources || undefined,
        harborageSitesObserved: v.harborageSitesObserved || undefined,
        additionalInformation: v.additionalInformation || undefined,
        photosOrMaps: v.photosOrMaps,
        exactSpot: v.exactSpot,
        areaFeet: isArea ? v.areaFeet : undefined,
      };

      const result = await updateBaitingRequest({ data: { ...payload, id: existing.id } });
      saved();
      await Promise.all(['baiting', 'review'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
      toast.success(
        result.needsResend
          ? 'Changes saved. Use "Resend updated request" to email Pestec the changes.'
          : 'Baiting request updated.',
      );
      onSaved(existing.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the baiting request. Your answers are still here.');
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || isUploading;
  const moved = placeChanged({ ...existing, location: existing.locationOfSewer }, { ...form, location: form.locationOfSewer });
  const checkSpot = moved && Boolean(existing.exactSpot) && form.exactSpot === existing.exactSpot;

  return (
    <div className="mx-auto w-full max-w-3xl pb-12">
      <Button type="button" variant="ghost" className="mb-3 -ml-3 h-11 cursor-pointer" onClick={cancel}>
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
        Back to request
      </Button>

      <header className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          {`Edit ${existing.requestNumber || 'request'}`}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Edit baiting request
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Updating a request that was already sent to Pestec marks it to be resent as an updated request.
        </p>
      </header>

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
              <p className="text-xs">This warning does not block submission if a new request is still needed.</p>
            </div>
          </div>
        </div>
      )}

      <Card asChild className="space-y-6 p-5 sm:p-7">
      <form
        ref={formRef}
        onSubmit={event => {
          event.preventDefault();
          void submitForm();
        }}
        noValidate
      >
        {/* Question 1 */}
        <Question number="1" title="Location" required>
          <div className={`inline-flex ${segmentGroupClass}`} role="group" aria-label="Location format">
            <button
              type="button"
              aria-pressed={locationMode === 'address'}
              onClick={() => setLocationMode('address')}
              className={segmentClass(locationMode === 'address')}
            >
              <PickedCheck on={locationMode === 'address'} />
              Street address
            </button>
            <button
              type="button"
              aria-pressed={locationMode === 'intersection'}
              onClick={() => setLocationMode('intersection')}
              className={segmentClass(locationMode === 'intersection')}
            >
              <PickedCheck on={locationMode === 'intersection'} />
              Intersection
            </button>
          </div>

          <Field
            label={locationMode === 'intersection' ? 'Primary street' : 'Street address or location name'}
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

          {isArea && (
            <Field label="How far should they look?" htmlFor="baiting-feet">
              <select id="baiting-feet" className={nativeSelectClass} value={form.areaFeet} onChange={event => set('areaFeet', Number(event.target.value))}>
                {[...new Set([...AREA_FEET, form.areaFeet])].sort((a, b) => a - b).map(feet => <option key={feet} value={feet}>{feet} feet</option>)}
              </select>
            </Field>
          )}
          {(needsSpot || existing.exactSpot) && (
            <Field label={`Where exactly?${needsSpot ? ` (${treatmentPointLabel(existing.sourceType)})` : ''}`} htmlFor="baiting-exact-spot" hint="Pestec sees this. Example: NW corner, in front of the bus stop." error={errors.exactSpot}>
              <Input
                id="baiting-exact-spot"
                className={fieldInputClass}
                maxLength={320}
                aria-invalid={Boolean(errors.exactSpot)}
                value={form.exactSpot}
                onChange={event => set('exactSpot', event.target.value)}
              />
            </Field>
          )}
          <div role="status">
            {checkSpot && (
              <p className="flex items-start gap-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                You changed the location. Check that “Where exactly?” is still right.
              </p>
            )}
          </div>
        </Question>

        {/* Question 2 */}
        <Question number="2" title="Date Rodent Activity Was Observed" required>
          <Field label="Date observed" htmlFor="baiting-date-observed" error={errors.dateActivityObserved}>
            <DatePicker
              id="baiting-date-observed"
              className="h-11"
              value={toDate(form.dateActivityObserved)}
              onChange={date => set('dateActivityObserved', date ? localDate(date) : '')}
              onUncommitted={setDateHalfTyped}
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
            <div className="flex items-center gap-1.5">
              <Input
                id="baiting-complaint-id"
                className={fieldInputClass}
                value={form.complaintIdEntered}
                onChange={event => set('complaintIdEntered', event.target.value)}
                placeholder="e.g. 420151 or HHVC-20261222-XXXXXX"
              />
              <RichTooltip
                title="Auto-linking complaints"
                description="Matches an existing complaint right away. If the complaint is entered later, the request links to it automatically."
                label="About Complaint ID auto-linking"
              />
            </div>
          </Field>
        </Question>

        {/* Question 4 */}
        <Question number="4" title="Observed Rodent Activity">
          <Field
            label="Signs observed"
            hint="Tap a sign to add it, then choose its level."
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

          {/* A note saved earlier stays in view without Other ticked: it is still sent to Pestec, so it can be read and cleared. */}
          {(form.observedRodentActivity.includes('Other') || form.otherActivityNote.trim() !== '' || existing.otherActivityNote.trim() !== '') && (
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
                  <PlainTooltip label="Remove file">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-11 w-11 shrink-0 cursor-pointer"
                      aria-label={`Remove ${file.filename}`}
                      onClick={() => set('photosOrMaps', form.photosOrMaps.filter((_, i) => i !== index))}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </PlainTooltip>
                </li>
              ))}
            </ul>
          )}
        </Question>

        <div className="border-t pt-4 sm:hidden">
          <Button type="button" variant="outline" className="h-11 w-full cursor-pointer" onClick={cancel}>
            Cancel
          </Button>
        </div>

        <div ref={bar} className="sticky bottom-[var(--bottom-nav-h,0px)] z-10 -mx-5 -mb-5 rounded-b-xl border-t bg-card/95 px-5 pb-[calc(0.75rem+max(0px,env(safe-area-inset-bottom)-var(--bottom-nav-h,0px)))] pt-3 backdrop-blur sm:static sm:m-0 sm:flex sm:justify-end sm:gap-3 sm:rounded-none sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4 sm:backdrop-blur-none">
          <Button type="button" variant="outline" className="hidden cursor-pointer sm:inline-flex" onClick={cancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy} className="h-12 w-full cursor-pointer text-base sm:h-11 sm:w-auto sm:min-w-52 sm:text-sm">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="mr-2 h-4 w-4" aria-hidden="true" />}
            {saving
              ? 'Saving...'
              : isUploading
                ? 'Uploading files...'
                : 'Save changes'}
          </Button>
        </div>
      </form>
      </Card>
      {dialog}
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
