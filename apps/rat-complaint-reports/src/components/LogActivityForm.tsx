import { useEffect, useRef, useState } from 'react';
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
import { DRAFT_PESTS, DRAFT_SIGNS, DRAFT_TREATMENT_POINTS, newPin, pinPayload, pinProblem, pinTitle, readActivityDraft, type ActivityDraft, type DraftPin } from '../lib/activity-draft';
import { captureDeviceGps } from '../lib/device-gps';
import { deleteDraftPhotos, loadDraftPhotos, saveDraftPhoto } from '../lib/draft-photos';
import { lookupCrossStreet } from '../lib/location.functions';
import { activityLevelBadgeClass } from '../lib/map-pins';
import { needsTreatment, treatmentPointLabel } from '../lib/locations';
import { newPlace, placePayload, placePins, type PinPlace } from '../lib/pin-place';
import { createQueuedPhotoFile, generateSubmissionKey, isOfflineOrNetworkError, type OfflineActivityAreaPayload, type QueuedPhotoFile } from '../lib/offline-queue';
import { addActivityArea } from '../lib/reports.functions';
import type { ComplaintSummary } from '../lib/reports.types';
import { highestSignLevel, signLabels } from '../lib/sign-levels';
import { locationChoicesQuery, LocationRadios, nearbyOption } from './LocationChoice';
import { LocationPicker, type PickedPoint } from './LocationPicker';
import { useOfflineSync } from './PendingSyncDrawer';
import { SignLevelList } from './SignLevelList';
import { ChoiceChips, Field, MultiChips, ToggleRow, fieldInputClass, fieldTextareaClass } from './field-controls';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS = 10;
const draftKey = (complaintId?: string) => `activity-draft:${complaintId ?? 'general'}`;
const emptyDraft = (): ActivityDraft => ({ groupKey: generateSubmissionKey(), pins: [] });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/**
 * Logs rodent activity: tap "Use my location" or the map for each spot, then send the pins to the supervisor
 * as one group. Where there is something to treat, it asks for what Pestec needs. Nothing here emails Pestec.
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

  const addPin = (point: { latitude: number; longitude: number }) => {
    const id = generateSubmissionKey();
    setDraft(current => ({ ...current, pins: [...current.pins, newPin(id, point, new Date())] }));
    setOpenPin(id);
    return id;
  };

  const useMyLocation = async () => {
    setLocating(true);
    try {
      // A fresh reading each time: the technician may have walked to the next spot.
      const point = await captureDeviceGps({ maximumAge: 0 });
      const id = addPin(point);
      // Without a map (offline) the coordinates stand in for the address.
      const place = await lookupRef.current?.(point.latitude, point.longitude).catch(() => null);
      if (place) describe(id, place);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not find your location. Tap the map to drop a pin.');
    } finally {
      setLocating(false);
    }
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
      if (queued) toast.info(`${plural(queued, 'pin')} saved on this phone. ${queued === 1 ? 'It goes' : 'They go'} to the supervisor when signal returns.`);
      else toast.success(`${plural(saved, 'pin')} sent to the supervisor.`);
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
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Log rodent activity</h1>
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
            onPinMove={(id, latitude, longitude) => change(id, { latitude, longitude, location: '', crossStreet: '', zipCode: '' })}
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
                  onChange={next => change(pin.id, next)}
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
            <Button type="button" className="h-12 w-full text-base" onClick={() => void send()} disabled={sending || isUploading}>
              {sending || isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
              {sending ? 'Sending…' : isUploading ? 'Uploading photo…' : `Send ${plural(pins.length, 'pin')} to supervisor`}
            </Button>
          </div>
        </div>
      )}
    </div>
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
  const level = highestSignLevel(pin.signs, pin.signLevels);
  const photoCount = pin.photos.length + waitingPhotos.length;
  const summary = [timeOf(pin.loggedAt), signLabels(pin.signs, pin.signLevels).join(', '), photoCount ? plural(photoCount, 'photo') : ''].filter(Boolean).join(' · ');
  const id = (name: string) => `${name}-${pin.id}`;
  const toTreat = needsTreatment(pin.treatmentPoint);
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
          <Field label={`Signs seen${toTreat ? '' : ' (optional)'}`}>
            <SignLevelList options={DRAFT_SIGNS} signs={pin.signs} levels={pin.signLevels} onChange={(signs, signLevels) => onChange({ signs, signLevels })} showMissing={Boolean(problem)} />
          </Field>
          <Field label="What should Pestec treat here?">
            <ChoiceChips name="What should Pestec treat here?" options={DRAFT_TREATMENT_POINTS} labels={{ Burrow: treatmentPointLabel('Burrow'), None: 'Nothing' }} value={pin.treatmentPoint || null} onChange={treatmentPoint => onChange({ treatmentPoint })} />
          </Field>
          {toTreat && (
            <Field label="Where exactly?" htmlFor={id('spot')} hint="Pestec sees this. Example: NW corner, in front of the bus stop.">
              <Input id={id('spot')} className={fieldInputClass} value={pin.exactSpot} maxLength={200} onChange={event => onChange({ exactSpot: event.target.value })} />
            </Field>
          )}
          {place && <LocationRadios name={id('place')} legend="Location" options={locationOptions(pin, place, pins, places)} value={place.choice} onChange={next => onChange({ place: next })} />}
          <Field label={`Photos${toTreat ? '' : ' (optional)'}`} htmlFor={id('photos')}>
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
          {toTreat && photoCount === 0 && <ToggleRow id={id('no-photo')} label="Couldn’t take a photo" checked={pin.photoSkipped} onChange={photoSkipped => onChange({ photoSkipped })} />}
          <details className="group rounded-lg border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              More details (optional)
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="space-y-4 border-t p-3">
              <Field label="Address" htmlFor={id('location')}><Input id={id('location')} className={fieldInputClass} value={pin.location} placeholder={pinTitle(pin)} maxLength={300} onChange={event => onChange({ location: event.target.value })} /></Field>
              <Field label="Cross street" htmlFor={id('cross')}><Input id={id('cross')} className={fieldInputClass} value={pin.crossStreet} maxLength={200} onChange={event => onChange({ crossStreet: event.target.value })} /></Field>
              <Field label="Pests"><MultiChips name="Pests" options={DRAFT_PESTS} value={pin.pests} onChange={pests => onChange({ pests })} /></Field>
              <Field label="Food or garbage sources" htmlFor={id('food')} hint="Pestec sees this. Leave out names and contact details."><Textarea id={id('food')} className={fieldTextareaClass} rows={2} maxLength={5000} value={pin.foodAndGarbageSources} onChange={event => onChange({ foodAndGarbageSources: event.target.value })} /></Field>
              <Field label="Harborage sites" htmlFor={id('harborage')} hint="Pestec sees this. Leave out names and contact details."><Textarea id={id('harborage')} className={fieldTextareaClass} rows={2} maxLength={5000} value={pin.harborageSitesObserved} onChange={event => onChange({ harborageSitesObserved: event.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tree wells" htmlFor={id('wells')}><Input id={id('wells')} inputMode="numeric" className={fieldInputClass} value={pin.treeWells} onChange={event => onChange({ treeWells: event.target.value })} /></Field>
                <Field label="Catch basins" htmlFor={id('basins')}><Input id={id('basins')} inputMode="numeric" className={fieldInputClass} value={pin.catchBasins} onChange={event => onChange({ catchBasins: event.target.value })} /></Field>
              </div>
              <ToggleRow id={id('roaches')} label="Cockroaches in a catch basin" checked={pin.cockroachesInCatchBasin} onChange={cockroachesInCatchBasin => onChange({ cockroachesInCatchBasin })} />
              <ToggleRow id={id('larvae')} label="Mosquito larvae in a catch basin" description="Emails the DPH mosquito alert list." checked={pin.mosquitoLarvaeInCatchBasin} onChange={mosquitoLarvaeInCatchBasin => onChange({ mosquitoLarvaeInCatchBasin })} />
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
    { value: 'later', title: 'Decide later', detail: 'A supervisor picks the location.' },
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
