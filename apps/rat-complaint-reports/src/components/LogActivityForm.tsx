import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, Crosshair, Loader2, Paperclip, Send, Trash2, WifiOff, X } from 'lucide-react';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { COUNT_LABELS, COUNTED_SIGNS, DRAFT_PESTS, DRAFT_SIGNS, DRAFT_TREATMENT_POINTS, isFailedBasin, isToTreat, needsSpot, newPin, pinPayload, pinProblem, pinTitle, readActivityDraft, suggestReportType, type ActivityDraft, type DraftPin } from '../lib/activity-draft';
import { captureDeviceGps } from '../lib/device-gps';
import { deleteDraftPhotos, loadDraftPhotos, saveDraftPhoto } from '../lib/draft-photos';
import { lookupCrossStreet } from '../lib/location.functions';
import { activityLevelBadgeClass } from '../lib/map-pins';
import { TREATMENT_LABELS } from '../lib/locations';
import { LIFE_STAGES, PESTICIDE_UNITS, REPORT_TYPES, ROACH_PLACES, STANDING_WATER, STREET_SIDES, WATER_SOURCES, type ReportType } from '../lib/pest-details';
import { newPesticide, PESTICIDE_CHOICES, PESTICIDES, type PesticideAnswer } from '../lib/pesticide';
import { newPlace, placePayload, placePins, type PinPlace } from '../lib/pin-place';
import { createQueuedPhotoFile, generateSubmissionKey, isOfflineOrNetworkError, type OfflineActivityAreaPayload, type QueuedPhotoFile } from '../lib/offline-queue';
import { addActivityArea } from '../lib/reports.functions';
import type { ComplaintSummary } from '../lib/reports.types';
import { highestSignLevel, SIGN_LEVELS, signLabels } from '../lib/sign-levels';
import { locationChoicesQuery, LocationRadios, nearbyOption } from './LocationChoice';
import { LocationPicker, type PickedPoint } from './LocationPicker';
import { useOfflineSync } from './PendingSyncDrawer';
import { SignLevelList } from './SignLevelList';
import { ChoiceChips, Field, MultiChips, ToggleRow, fieldInputClass, fieldTextareaClass, nativeSelectClass } from './field-controls';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS = 10;
const PEST_LABELS = { 'Other pest': 'Other' };
const UNIT_LABELS: Partial<Record<(typeof PESTICIDE_UNITS)[number], string>> = { 'fl oz': 'fluid ounces', Briquets: 'briquets' };
/** Now, in the form a datetime-local input takes. */
const localNow = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const draftKey = (complaintId?: string) => `activity-draft:${complaintId ?? 'general'}`;
const emptyDraft = (): ActivityDraft => ({ groupKey: generateSubmissionKey(), pins: [] });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/**
 * Logs what a technician saw: tap "Use my location" or the map for each spot, then send the pins
 * as one group. Each pest opens its own questions. Nothing here emails Pestec, but mosquitoes email the DPH alert list.
 */
export function LogActivityForm({ complaint, onCancel, onDone }: { complaint?: ComplaintSummary; onCancel: () => void; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { isOnline, enqueueActivityArea } = useOfflineSync();
  const { upload, isUploading } = useUpload();
  const [draft, setDraft] = useState<ActivityDraft>(emptyDraft);
  const [openPin, setOpenPin] = useState('');
  const [files, setFiles] = useState<Record<string, QueuedPhotoFile[]>>({});
  const [restored, setRestored] = useState(false);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const lookupRef = useRef<((latitude: number, longitude: number) => Promise<PickedPoint>) | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const noActivityKey = useRef(generateSubmissionKey());
  const key = draftKey(complaint?.id);
  const { pins } = draft;
  const choices = useQuery(locationChoicesQuery);
  const placed = placePins(pins, choices.data, complaint?.locationRecordId, draft.places);
  const problemWith = (pin: DraftPin) => pinProblem(pin, files[pin.id]?.length ?? 0) || (placed.get(pin.id)?.choice ? '' : 'Choose a location for this pin.');

  // Pins stay on this phone until they're sent, so a closed tab doesn't lose the session.
  useEffect(() => {
    let saved: ActivityDraft | null = null;
    try { saved = readActivityDraft(window.localStorage.getItem(key)); } catch { /* storage blocked */ }
    if (saved) {
      setDraft(saved);
      toast.info(`Restored ${plural(saved.pins.length, 'unsent pin')} from this phone.`, { id: 'activity-draft' });
    }
    setRestored(true);
    let current = true;
    loadDraftPhotos(key, saved?.pins.map(pin => pin.id) ?? [])
      .then(found => {
        // Photos added while these were loading go after them.
        if (current) setFiles(added => ({ ...added, ...Object.fromEntries(Object.entries(found).map(([id, photos]) => [id, [...photos, ...(added[id] ?? []).filter(file => !photos.some(photo => photo.id === file.id))]])) }));
      })
      .catch(() => { if (current && saved) toast.warning('Could not check this phone for unsent photos. Check each pin before sending.'); });
    return () => { current = false; };
  }, [key]);
  useEffect(() => {
    if (!restored) return;
    try {
      if (draft.pins.length) window.localStorage.setItem(key, JSON.stringify(draft));
      else window.localStorage.removeItem(key);
    } catch { /* storage full or blocked */ }
  }, [draft, restored, key]);

  const change = (id: string, next: Partial<DraftPin>) =>
    setDraft(current => ({ ...current, pins: current.pins.map(pin => (pin.id === id ? { ...pin, ...next } : pin)) }));

  /** Fills in what was found for a point, unless the pin has been dragged somewhere else since. */
  const fillAt = (id: string, point: { latitude: number; longitude: number }, next: Partial<DraftPin>) =>
    setDraft(current => ({
      ...current,
      pins: current.pins.map(pin => (pin.id === id && pin.latitude === point.latitude && pin.longitude === point.longitude ? { ...pin, ...next } : pin)),
    }));

  const describe = (id: string, point: PickedPoint) => {
    fillAt(id, point, {
      location: point.address ?? '', crossStreet: point.crossStreet ?? '',
      zipCode: point.zipCode ?? '', locationType: point.locationType,
    });
    if (point.crossStreet) return;
    void lookupCrossStreet({ data: { latitude: point.latitude, longitude: point.longitude, street: point.street || undefined } })
      .then(result => { if (result.crossStreet) fillAt(id, point, { crossStreet: result.crossStreet }); })
      .catch(() => {});
  };

  const addPin = (point: { latitude: number; longitude: number }, reportType: ReportType | '' = '') => {
    const id = generateSubmissionKey();
    setDraft(current => ({ ...current, pins: [...current.pins, { ...newPin(id, point, new Date()), reportType }] }));
    setOpenPin(id);
    return id;
  };

  const useMyLocation = async () => {
    setLocating(true);
    try {
      // A fresh reading each time: the technician may have walked to the next spot.
      const point = await captureDeviceGps({ maximumAge: 0 });
      const id = addPin(point, 'Field visit');
      // Without a map (offline) the coordinates stand in for the address.
      const place = await lookupRef.current?.(point.latitude, point.longitude).catch(() => null);
      if (place) describe(id, place);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not find your location. Tap the map to drop a pin.');
    } finally {
      setLocating(false);
    }
  };

  /** Only a suggestion: it never replaces a choice, and without GPS the technician makes one. */
  const suggestVisit = async (pin: DraftPin) => {
    const phone = await captureDeviceGps({ maximumAge: 0 }).catch(() => null);
    const reportType = suggestReportType(pin, phone);
    if (!reportType) return;
    setDraft(current => ({ ...current, pins: current.pins.map(item => (item.id === pin.id && !item.reportType && item.latitude === pin.latitude && item.longitude === pin.longitude ? { ...item, reportType } : item)) }));
  };

  const removePin = (id: string) => {
    setDraft(current => ({ ...current, pins: current.pins.filter(pin => pin.id !== id) }));
    void deleteDraftPhotos((files[id] ?? []).map(file => file.id)).catch(() => {});
    setFiles(({ [id]: _removed, ...rest }) => rest);
  };

  const removeWaitingPhoto = (pinId: string, fileId: string) => {
    void deleteDraftPhotos([fileId]).catch(() => {});
    setFiles(current => ({ ...current, [pinId]: (current[pinId] ?? []).filter(file => file.id !== fileId) }));
  };

  const addPhotos = async (pin: DraftPin, chosen: FileList | null) => {
    const room = MAX_PHOTOS - pin.photos.length - (files[pin.id]?.length ?? 0);
    const picked = Array.from(chosen ?? []);
    const valid = picked.filter(file => file.size <= MAX_FILE_BYTES).slice(0, Math.max(0, room));
    if (valid.length < picked.length) toast.error(`Some photos were skipped. The limit is ${MAX_PHOTOS} per pin, 10 MB each.`);
    for (const file of valid) {
      const keep = async () => {
        const waiting = createQueuedPhotoFile(file);
        setFiles(current => ({ ...current, [pin.id]: [...(current[pin.id] ?? []), waiting] }));
        try { await saveDraftPhoto(key, pin.id, waiting); }
        catch { toast.warning('This phone could not store the photo. Keep this page open until you send.', { id: 'draft-photo' }); }
      };
      if (!isOnline) { await keep(); continue; }
      try {
        const { url } = await upload(file);
        setDraft(current => ({ ...current, pins: current.pins.map(item => (item.id === pin.id ? { ...item, photos: [...item.photos, { url, filename: file.name }] } : item)) }));
      } catch (error) {
        if (isOfflineOrNetworkError(error, isOnline)) await keep();
        else toast.error(error instanceof Error ? error.message : 'Photo upload failed.');
      }
    }
  };

  /** Saves now, or keeps it on the phone to sync later. Returns whether it had to wait. */
  const saveOrQueue = async (submissionKey: string, payload: OfflineActivityAreaPayload, waiting: QueuedPhotoFile[]) => {
    const queue = async () => {
      await enqueueActivityArea({ submissionKey, complaintId: complaint?.id ?? '', complaintNumber: complaint?.complaintId, files: waiting, payload });
      return true;
    };
    if (!isOnline) return queue();
    try {
      const photos = [...payload.photos];
      for (const file of waiting) photos.push({ url: (await upload(file.blob, file.filename)).url, filename: file.filename });
      await addActivityArea({ data: { ...payload, photos, submissionKey } });
      return false;
    } catch (error) {
      if (isOfflineOrNetworkError(error, isOnline)) return queue();
      throw error;
    }
  };

  const refresh = () => Promise.all(['complaints', 'activityMap', 'review', 'locations'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));

  const send = async () => {
    const problem = pins.find(pin => problemWith(pin));
    if (problem) {
      setShowProblems(true);
      setOpenPin(problem.id);
      toast.error(`Pin ${pins.indexOf(problem) + 1}: ${problemWith(problem)}`);
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-pin="${problem.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setSending(true);
    // Settle every pin's location now. Pins leave the draft as they save, and the rest may share a new location with them.
    const locations = new Map(pins.map(pin => [pin.id, placePayload(placed.get(pin.id)?.choice ?? '', pins, draft.places)]));
    const made = [...locations.values()].flatMap(({ newLocation }) => (newLocation ? [[newLocation.key, newLocation] as const] : []));
    setDraft(current => ({
      ...current,
      pins: current.pins.map(pin => ({ ...pin, place: placed.get(pin.id)?.choice ?? pin.place })),
      places: { ...current.places, ...Object.fromEntries(made) },
    }));
    let queued = 0;
    let saved = 0;
    try {
      for (const pin of pins) {
        const waited = await saveOrQueue(pin.id, pinPayload(pin, draft.groupKey, complaint?.id, locations.get(pin.id), files[pin.id]?.length ?? 0), files[pin.id] ?? []);
        if (waited) queued += 1;
        else saved += 1;
        // Saved pins leave the draft right away, so a failure later on never sends them twice.
        removePin(pin.id);
      }
      if (queued) toast.info(`${plural(queued, 'pin')} saved on this phone. ${queued === 1 ? 'It sends' : 'They send'} when signal returns.`);
      else toast.success(`${plural(saved, 'pin')} sent.`);
      onDone();
    } catch (error) {
      const left = pins.length - saved - queued;
      toast.error(`${saved + queued ? `${plural(saved + queued, 'pin')} saved, ${left} left. ` : ''}${error instanceof Error ? error.message : 'Could not save this activity.'}`);
    } finally {
      setSending(false);
      void refresh();
    }
  };

  const recordNoActivity = async () => {
    if (!complaint) return;
    setSending(true);
    try {
      const { latitude, longitude, dateObserved, loggedAt } = newPin('', { latitude: complaint.latitude ?? 0, longitude: complaint.longitude ?? 0 }, new Date());
      const hasPin = complaint.latitude !== null && complaint.longitude !== null;
      const waited = await saveOrQueue(noActivityKey.current, {
        complaintId: complaint.id, groupKey: noActivityKey.current, loggedAt, dateObserved, noActivityObserved: true,
        location: complaint.address || 'Complaint address', crossStreet: complaint.crossStreet || undefined, zipCode: complaint.zipCode || undefined,
        ...(hasPin ? { latitude, longitude } : {}), signsObserved: [], photos: [],
      }, []);
      toast.success(waited ? 'Saved on this phone. It syncs when signal returns.' : 'Recorded: no activity found.');
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this.');
    } finally {
      setSending(false);
      void refresh();
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl pb-32">
      <Button type="button" variant="ghost" className="-ml-3 mb-2 h-11" onClick={onCancel}>
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />Back
      </Button>
      <header className="mb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Log activity</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {complaint ? `For complaint ${complaint.complaintId}, ${complaint.address}. ` : ''}Add a pin at each spot, then send them together.
        </p>
      </header>

      {!isOnline && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-lg bg-warning p-3 text-sm text-warning-foreground">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          No signal. “Use my location” still works, and your pins are sent when you’re back online.
        </p>
      )}

      <section aria-label="Add a pin" className="space-y-3 rounded-lg border bg-card p-4 sm:p-5">
        <Button type="button" className="h-14 w-full text-base" onClick={() => void useMyLocation()} disabled={locating || sending}>
          {locating ? <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" /> : <Crosshair className="mr-2 h-5 w-5" aria-hidden="true" />}
          {locating ? 'Finding you…' : 'Use my location'}
        </Button>
        {restored && (
          <LocationPicker
            center={complaint}
            lookupRef={lookupRef}
            pins={pins.map((pin, index) => ({ id: pin.id, label: String(index + 1), latitude: pin.latitude, longitude: pin.longitude }))}
            onPinAdd={(latitude, longitude) => addPin({ latitude, longitude })}
            onPinMove={(id, latitude, longitude) => {
              const pin = pins.find(item => item.id === id);
              if (!pin) return;
              // A field visit was true of the old spot, so it is worked out again. Backdated stays, with its time.
              const moved = { latitude, longitude, location: '', crossStreet: '', zipCode: '', reportType: pin.reportType === 'Field visit' ? '' as const : pin.reportType };
              change(id, moved);
              if (pin.pests.includes('Mosquitoes') && !moved.reportType) void suggestVisit({ ...pin, ...moved });
            }}
            onPinDescribe={describe}
            hint="Or tap the map to drop a pin. Drag a pin to move it."
          />
        )}
      </section>

      {pins.length > 0 && (
        <section aria-labelledby="pins-heading" className="mt-5">
          <h2 id="pins-heading" className="mb-2 text-base font-semibold">{plural(pins.length, 'pin')} to send</h2>
          <ol ref={listRef} className="space-y-3">
            {pins.map((pin, index) => (
              <li key={pin.id} data-pin={pin.id} className="rounded-lg border bg-card">
                <PinCard
                  pin={pin}
                  number={index + 1}
                  open={openPin === pin.id}
                  problem={showProblems ? problemWith(pin) : ''}
                  place={placed.get(pin.id)}
                  pins={pins}
                  places={draft.places}
                  waitingPhotos={files[pin.id] ?? []}
                  onToggle={() => setOpenPin(openPin === pin.id ? '' : pin.id)}
                  onChange={next => {
                    change(pin.id, next);
                    if (next.pests?.includes('Mosquitoes') && !pin.pests.includes('Mosquitoes') && !pin.reportType) void suggestVisit(pin);
                  }}
                  onRemove={() => removePin(pin.id)}
                  onPhotos={chosen => void addPhotos(pin, chosen)}
                  onRemoveWaitingPhoto={fileId => removeWaitingPhoto(pin.id, fileId)}
                />
              </li>
            ))}
          </ol>
        </section>
      )}

      {complaint && pins.length === 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
          <p className="text-sm text-muted-foreground">Checked this complaint and found nothing?</p>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button type="button" variant="outline" className="h-11" disabled={sending}>No activity found</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Record that no activity was found?</AlertDialogTitle>
                <AlertDialogDescription>{complaint.status === 'Closed' ? 'The complaint stays Closed.' : 'The complaint’s status changes to No Activity.'}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
                <AlertDialogAction className="min-h-11" onClick={() => void recordNoActivity()}>No activity found</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}

      {pins.length > 0 && (
        <div className="fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-3xl">
            {complaint?.status === 'Open' && pins.every(pin => pin.pests.length && !pin.pests.includes('Rats')) && (
              <p role="status" className="mb-2 text-sm font-medium">No rats logged. This complaint will be marked No Activity.</p>
            )}
            <Button type="button" className="h-12 w-full text-base" onClick={() => void send()} disabled={sending || isUploading}>
              {sending || isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
              {sending ? 'Sending…' : isUploading ? 'Uploading photo…' : `Send ${plural(pins.length, 'pin')}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The questions for one pest. */
function PestSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 rounded-lg border p-3">
      <div>
        <h3 className="text-sm font-bold">{title}</h3>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function SpotField({ pin, onChange }: { pin: DraftPin; onChange: (next: Partial<DraftPin>) => void }) {
  return (
    <Field label="Where exactly?" hint="Pestec sees this. Choose the corner at an intersection, or the side of the street mid-block.">
      <ChoiceChips name="Corner or side of the street" options={STREET_SIDES} value={pin.side || null} onChange={side => onChange({ side: pin.side === side ? '' : side })} />
      <Input aria-label="Describe the spot" className={fieldInputClass} value={pin.exactSpot} maxLength={200} placeholder="Example: in front of the bus stop" onChange={event => onChange({ exactSpot: event.target.value })} />
    </Field>
  );
}

/** How much of one product. The label details are asked only for a product that isn't on the list. */
function PesticideFields({ item, id, onChange }: { item: PesticideAnswer; id: string; onChange: (next: Partial<PesticideAnswer>) => void }) {
  const listed = item.product === 'Other' ? null : PESTICIDES[item.product];
  const amount = (label: string) => <Field label={label} htmlFor={`${id}-amount`}><Input id={`${id}-amount`} inputMode="decimal" className={fieldInputClass} value={item.amount} maxLength={8} onChange={event => onChange({ amount: event.target.value })} /></Field>;
  if (listed) return amount(`${item.product}: how many ${UNIT_LABELS[listed.unit] ?? listed.unit}?`);
  return (
    <>
      <Field label="Other product name" htmlFor={`${id}-name`}><Input id={`${id}-name`} className={fieldInputClass} value={item.name ?? ''} maxLength={200} onChange={event => onChange({ name: event.target.value })} /></Field>
      <Field label="Registration number" htmlFor={`${id}-registration`} hint="On the label, after “EPA Reg. No.”"><Input id={`${id}-registration`} className={fieldInputClass} value={item.registration ?? ''} maxLength={60} onChange={event => onChange({ registration: event.target.value })} /></Field>
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        {amount('Amount')}
        <Field label="Unit" htmlFor={`${id}-unit`}>
          <select id={`${id}-unit`} className={nativeSelectClass} value={item.unit ?? ''} onChange={event => onChange({ unit: PESTICIDE_UNITS.find(unit => unit === event.target.value) })}>
            <option value="" disabled>Choose…</option>
            {PESTICIDE_UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
          </select>
        </Field>
      </div>
    </>
  );
}

function PinCard({ pin, number, open, problem, place, pins, places, waitingPhotos, onToggle, onChange, onRemove, onPhotos, onRemoveWaitingPhoto }: {
  pin: DraftPin;
  number: number;
  open: boolean;
  problem: string;
  place: PinPlace | undefined;
  pins: DraftPin[];
  places: ActivityDraft['places'];
  waitingPhotos: QueuedPhotoFile[];
  onToggle: () => void;
  onChange: (next: Partial<DraftPin>) => void;
  onRemove: () => void;
  onPhotos: (files: FileList | null) => void;
  onRemoveWaitingPhoto: (id: string) => void;
}) {
  const has = (pest: DraftPin['pests'][number]) => pin.pests.includes(pest);
  const signs = has('Rats') ? pin.signs : [];
  const level = highestSignLevel(signs, pin.signLevels) ?? (has('Mosquitoes') ? pin.mosquitoLevel : '');
  const photoCount = pin.photos.length + waitingPhotos.length;
  const summary = [timeOf(pin.loggedAt), pin.pests.map(pest => (pest === 'Other pest' ? pin.otherPest.trim() || 'Other' : pest)).join(', '), signLabels(signs, pin.signLevels).join(', '), photoCount ? plural(photoCount, 'photo') : ''].filter(Boolean).join(' · ');
  const id = (name: string) => `${name}-${pin.id}`;
  const toTreat = isToTreat(pin);
  const photoNeeded = needsSpot(pin);
  return (
    <>
      <div className="flex items-center gap-1 p-2">
        <button type="button" aria-expanded={open} aria-controls={id('pin')} onClick={onToggle} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-md px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">{number}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{pinTitle(pin)}</span>
            <span className="block truncate text-xs text-muted-foreground">{summary}</span>
          </span>
          {level && <Badge className={activityLevelBadgeClass(level)}>{level}</Badge>}
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" onClick={onRemove} aria-label={`Remove pin ${number}`}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      {problem && <p role="alert" className="px-4 pb-3 text-xs font-medium text-destructive">{problem}</p>}
      {open && (
        <div id={id('pin')} className="space-y-4 border-t p-4">
          <Field label="What did you see?" hint="Choose all that apply.">
            <MultiChips name="What did you see?" options={DRAFT_PESTS} labels={PEST_LABELS} value={pin.pests} onChange={pests => onChange({ pests: DRAFT_PESTS.filter(pest => pests.includes(pest)) })} />
          </Field>
          {has('Rats') && (
            <PestSection title="Rats">
              <Field label="Signs seen">
                <SignLevelList options={DRAFT_SIGNS} signs={pin.signs} levels={pin.signLevels} onChange={(next, signLevels) => onChange({ signs: next, signLevels })} showMissing={Boolean(problem)} counts={{ signs: COUNTED_SIGNS, labels: COUNT_LABELS }} />
              </Field>
              <Field label="What should Pestec treat here?">
                <ChoiceChips name="What should Pestec treat here?" options={DRAFT_TREATMENT_POINTS} labels={TREATMENT_LABELS} value={pin.treatmentPoint || null} onChange={treatmentPoint => onChange({ treatmentPoint })} />
              </Field>
              {toTreat && (
                <SpotField pin={pin} onChange={onChange} />
              )}
            </PestSection>
          )}
          {has('Mosquitoes') && (
            <PestSection title="Mosquitoes" note="Sending this emails the DPH mosquito alert list.">
              <Field label="Is this a field visit or a backdated report?" hint="Backdated means you saw them earlier and are entering it now.">
                <ChoiceChips name="Is this a field visit or a backdated report?" options={REPORT_TYPES} value={pin.reportType || null} onChange={reportType => onChange({ reportType })} />
              </Field>
              {pin.reportType === 'Backdated report' && (
                <Field label="When were they seen?" htmlFor={id('seen')}>
                  <Input id={id('seen')} type="datetime-local" className={fieldInputClass} max={localNow()} value={pin.seenAt} onChange={event => onChange({ seenAt: event.target.value })} />
                </Field>
              )}
              <Field label="Is there standing water?">
                <ChoiceChips name="Is there standing water?" columns={3} options={STANDING_WATER} value={pin.standingWater || null} onChange={standingWater => onChange({ standingWater })} />
              </Field>
              {pin.standingWater === 'Yes' && <Field label="Where is the standing water?" hint="Choose all that apply.">
                <MultiChips name="Where is the standing water?" options={WATER_SOURCES} value={pin.waterSources} onChange={next => onChange({ waterSources: WATER_SOURCES.filter(item => next.includes(item)) })} />
                {pin.waterSources.includes('Other') && <Input aria-label="Describe where the water is" className={fieldInputClass} value={pin.waterOther} maxLength={100} placeholder="Example: birdbath" onChange={event => onChange({ waterOther: event.target.value })} />}
              </Field>}
              <Field label="Life stage" hint="Choose all that apply.">
                <MultiChips name="Life stage" options={LIFE_STAGES} value={pin.lifeStages} onChange={next => onChange({ lifeStages: LIFE_STAGES.filter(item => next.includes(item)) })} />
              </Field>
              {isFailedBasin(pin) && (
                <>
                  <p role="status" className="rounded-md bg-muted p-3 text-sm">Pestec treats catch basins every month, so larvae or pupae here mean the treatment failed.</p>
                  {!toTreat && <SpotField pin={pin} onChange={onChange} />}
                </>
              )}
              <Field label="How many mosquitoes?">
                <ChoiceChips name="How many mosquitoes?" columns={3} options={SIGN_LEVELS} value={pin.mosquitoLevel || null} onChange={mosquitoLevel => onChange({ mosquitoLevel })} />
              </Field>
              <Field label="Did you apply pesticide?">
                <ChoiceChips name="Did you apply pesticide?" options={['No', 'Yes'] as const} value={pin.pesticideApplied || null} onChange={pesticideApplied => onChange({ pesticideApplied })} />
              </Field>
              {pin.pesticideApplied === 'Yes' && (
                <>
                  <Field label="Which did you apply?" hint="Choose both if you used both.">
                    <MultiChips name="Which did you apply?" options={PESTICIDE_CHOICES} value={pin.pesticides.map(item => item.product)} onChange={next => onChange({ pesticides: PESTICIDE_CHOICES.filter(item => next.includes(item)).map(item => pin.pesticides.find(used => used.product === item) ?? newPesticide(item, pin.waterSources)) })} />
                  </Field>
                  {pin.pesticides.map(item => <PesticideFields key={item.product} item={item} id={id(`pesticide-${PESTICIDE_CHOICES.indexOf(item.product)}`)} onChange={next => onChange({ pesticides: pin.pesticides.map(used => (used.product === item.product ? { ...used, ...next } : used)) })} />)}
                  {pin.reportType === 'Backdated report' && (
                    <Field label="When did you apply it?" htmlFor={id('applied')}>
                      <Input id={id('applied')} type="datetime-local" className={fieldInputClass} max={localNow()} value={pin.appliedAt || pin.seenAt} onChange={event => onChange({ appliedAt: event.target.value })} />
                    </Field>
                  )}
                </>
              )}
            </PestSection>
          )}
          {has('Cockroaches') && (
            <PestSection title="Cockroaches">
              <Field label="Where are the cockroaches?" hint="Choose all that apply.">
                <MultiChips name="Where are the cockroaches?" options={ROACH_PLACES} value={pin.roachPlaces} onChange={next => onChange({ roachPlaces: ROACH_PLACES.filter(item => next.includes(item)) })} />
                {pin.roachPlaces.includes('Other') && <Input aria-label="Describe where the cockroaches are" className={fieldInputClass} value={pin.roachOther} maxLength={100} onChange={event => onChange({ roachOther: event.target.value })} />}
              </Field>
            </PestSection>
          )}
          {has('Other pest') && (
            <PestSection title="Other">
              <Field label="What was it?" htmlFor={id('other')}><Input id={id('other')} className={fieldInputClass} value={pin.otherPest} maxLength={200} placeholder="Example: mice" onChange={event => onChange({ otherPest: event.target.value })} /></Field>
            </PestSection>
          )}
          {place && <LocationRadios name={id('place')} legend="Location" options={locationOptions(pin, place, pins, places)} value={place.choice} onChange={next => onChange({ place: next })} />}
          <Field label={`Photos${photoNeeded ? '' : ' (optional)'}`} htmlFor={id('photos')}>
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium focus-within:ring-2 focus-within:ring-ring hover:bg-muted">
              <Paperclip className="h-4 w-4" aria-hidden="true" />Add photos
              <input id={id('photos')} type="file" accept="image/*" multiple className="sr-only" onChange={event => { onPhotos(event.target.files); event.target.value = ''; }} />
            </label>
            {photoCount > 0 && (
              <ul className="space-y-1">
                {pin.photos.map(photo => <PhotoRow key={photo.url} name={photo.filename} onRemove={() => onChange({ photos: pin.photos.filter(item => item.url !== photo.url) })} />)}
                {waitingPhotos.map(file => <PhotoRow key={file.id} name={`${file.filename} (on this phone)`} onRemove={() => onRemoveWaitingPhoto(file.id)} />)}
              </ul>
            )}
          </Field>
          {photoNeeded && photoCount === 0 && <ToggleRow id={id('no-photo')} label="Couldn’t take a photo" checked={pin.photoSkipped} onChange={photoSkipped => onChange({ photoSkipped })} />}
          <details className="group rounded-lg border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              More details (optional)
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="space-y-4 border-t p-3">
              <Field label="Address" htmlFor={id('location')}><Input id={id('location')} className={fieldInputClass} value={pin.location} placeholder={pinTitle(pin)} maxLength={300} onChange={event => onChange({ location: event.target.value })} /></Field>
              <Field label="Cross street" htmlFor={id('cross')}><Input id={id('cross')} className={fieldInputClass} value={pin.crossStreet} maxLength={200} onChange={event => onChange({ crossStreet: event.target.value })} /></Field>
              <Field label="Food or garbage sources" htmlFor={id('food')} hint="Pestec sees this. Leave out names and contact details."><Textarea id={id('food')} className={fieldTextareaClass} rows={2} maxLength={5000} value={pin.foodAndGarbageSources} onChange={event => onChange({ foodAndGarbageSources: event.target.value })} /></Field>
              <Field label="Harborage sites" htmlFor={id('harborage')} hint="Pestec sees this. Leave out names and contact details."><Textarea id={id('harborage')} className={fieldTextareaClass} rows={2} maxLength={5000} value={pin.harborageSitesObserved} onChange={event => onChange({ harborageSitesObserved: event.target.value })} /></Field>
              <Field label="Notes" htmlFor={id('notes')} hint="For staff only. Pestec never sees these."><Textarea id={id('notes')} className={fieldTextareaClass} rows={3} maxLength={5000} value={pin.details} onChange={event => onChange({ details: event.target.value })} /></Field>
            </div>
          </details>
        </div>
      )}
    </>
  );
}

/** Existing locations nearby first, nearest first, then new ones, then leaving it to a supervisor. */
function locationOptions(pin: DraftPin, { nearby, shared, choice }: PinPlace, pins: readonly DraftPin[], places: ActivityDraft['places']) {
  const own = newPlace(pin.id, pins, places);
  const near = nearby.slice(0, 6);
  const picked = nearby.find(location => choice === `id:${location.id}`);
  if (picked && !near.includes(picked)) near.push(picked);
  return [
    ...near.map(nearbyOption),
    ...shared.map(place => ({ value: `new:${place.key}`, title: place.address, detail: `New ${place.kind.toLowerCase()}, same as another pin` })),
    ...(own ? [{ value: `new:${pin.id}`, title: `New location: ${own.address}`, detail: own.kind }] : []),
    { value: 'later', title: 'Decide later', detail: !pin.pests.length || pin.pests.includes('Rats') ? 'A supervisor picks the location.' : 'The pin still shows on the map.' },
  ];
}

function PhotoRow({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-2 rounded-md bg-muted/50 pl-3 text-sm">
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={onRemove} aria-label={`Remove ${name}`}><X className="h-4 w-4" aria-hidden="true" /></Button>
    </li>
  );
}
