import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { format, parse } from 'date-fns';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronDown, Crosshair, ImageOff, MapPin, Plus, Save, Trash2, WifiOff, X } from 'lucide-react';
import { uploadFile } from 'zitejs/upload';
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
import { Banner } from '@project/components/ui/banner';
import { EmptyState } from '@project/components/ui/empty-state';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { DatePicker, DateTimePicker } from '@project/components/ui/date-picker';
import { Textarea } from '@project/components/ui/textarea';
import { Spinner } from '@project/components/ui/spinner';
import { Disclosure } from '@project/components/ui/disclosure';
import { FileButton } from '@project/components/ui/file-button';
import { LOG_ACTIVITY_COPY, mapPinsHeading, partialSaveMessage, restoredDraftMessage } from '../lib/activity-copy';
import { appliedAtOn, appliedOnDay, changeRecording, changeSeenTime, clockOf, complaintPin, COUNT_LABELS, COUNTED_SIGNS, FIELD_RODENT_SIGNS, isBackdated, isFailedBasin, isToTreat, isUnanswered, localDay, dayBefore, newPin, phoneAtPin, pickSides, pickWaterSources, pinPayload, pinProblemAt, pinTitle, putPinBack, readActivityDraft, saveActivityDraft, seenAt, sendProblemMessage, type ActivityDraft, type DraftPin, type PinProblem, type PinQuestion } from '../lib/activity-draft';
import { captureDeviceGps } from '../lib/device-gps';
import { deleteDraftPhotos, loadDraftPhotos, saveDraftPhoto } from '../lib/draft-photos';
import { lookupCrossStreet } from '../lib/location.functions';
import { isInSf, OUTSIDE_SF } from '../lib/sf-bounds';
import { scrollBehavior } from '../lib/motion';
import { plainType, typeNoun } from '../lib/locations';
import { ROACH_PLACES, STREET_SIDES, WATER_SOURCES } from '../lib/pest-details';
import { newPesticide, PESTICIDE_CHOICES, pesticideProblem } from '../lib/pesticide';
import { BackdatedPill } from './BackdatedPill';
import { addressProblem, asksAddress, newPlace, pinHeading, placeForComplaint, placeHint, placePayload, type PinPlace } from '../lib/pin-place';
import { ALERT_FAILED, createQueuedPhotoFile, generateSubmissionKey, isOfflineOrNetworkError, type OfflineActivityAreaPayload, type QueuedPhotoFile } from '../lib/offline-queue';
import { addActivityArea } from '../lib/reports.functions';
import type { ComplaintSummary } from '../lib/reports.types';
import { highestSignLevel, SIGN_LEVELS } from '../lib/sign-levels';
import { photoExifDateTime, photoExifPoint, readPhotoExif } from '../lib/photo-exif';
import { SignLevelList } from './SignLevelList';
import { locationChoicesQuery, nearbyOption, PinLocation } from './LocationChoice';
import { LocationPicker, type PickedPoint } from './LocationPicker';
import { useOfflineSync } from './PendingSyncDrawer';
import { PlainTooltip } from './PlainTooltip';
import { ChoiceChips, Described, Field, MultiChips, ToggleRow, fieldInputClass, fieldTextareaClass, type FieldProps } from './field-controls';
import { PesticideFields } from './PesticideFields';
import { levelTone } from '../lib/status';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS = 10;
const ACTIVITY_CHOICES = ['Rodent activity', 'Pesticide application'] as const;
/** Names a pin's second date box, when its pesticide was applied, beside the pin's own date. */
const appliedDateOf = (pinId: string) => `${pinId}:applied`;
const ACTIVITY_LABELS = { Rats: 'Rodent activity', Mosquitoes: 'Mosquito activity' };
const RODENT_SIGN_LABELS = { 'Live Rodent': 'Live animal', 'Damaged Toters': 'Chewed toters', Burrows: 'Rodent burrow' };
const TECHNICIAN_LIFE_STAGES = ['Egg raft', 'Larvae', 'Pupae'] as const;
const draftKey = (complaintId?: string) => `activity-draft:${complaintId ?? 'general'}`;
/** How long Send waits for the server, plus extra time for each photo. */
const SEND_WAIT_MS = 20_000;
const PHOTO_WAIT_MS = 30_000;
/** How long Send waits for the list of locations before saving the pins without it. */
const LIST_WAIT_MS = 8_000;
/** One message at a time about Send, so an old warning doesn't sit next to the one that says it worked. */
const SEND_MESSAGE = 'activity-send';
const emptyDraft = (): ActivityDraft => ({ groupKey: generateSubmissionKey(), pins: [] });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
/** Tall enough to tap: the stock toast button is 24px high. */
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }).format(new Date(iso));
/** When the pin was seen, for its header: the time it was dropped, or the earlier day for a backdated one. */
function seenLabel(pin: DraftPin) {
  if (!isBackdated(pin)) return timeOf(pin.loggedAt);
  const at = new Date(seenAt(pin) || `${pin.dateObserved}T12:00`);
  if (Number.isNaN(at.getTime())) return 'No date';
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' }).format(at);
  return seenAt(pin) ? `${day}, ${timeOf(at.toISOString())}` : day;
}

/**
 * Logs what a technician saw: tap "Use my location" or the map for each spot, then send the pins
 * as one group. From a complaint, it opens on the questions with the complaint's location filled in, and no map.
 * Each pest opens its own questions. Nothing here emails Pestec, but mosquitoes email the DPH alert list.
 */
export function LogActivityForm({ complaint, backLabel, onCancel, onDone }: { complaint?: ComplaintSummary; backLabel: string; onCancel: () => void; onDone: (waiting: boolean) => void }) {
  const queryClient = useQueryClient();
  const { isOnline, enqueueActivityArea, sendNow } = useOfflineSync();
  const [draft, setDraft] = useState<ActivityDraft>(emptyDraft);
  const [openPin, setOpenPin] = useState('');
  const [mapOpen, setMapOpen] = useState(true);
  const locationControlsRef = useRef<HTMLElement>(null);
  const gpsButtonRef = useRef<HTMLButtonElement>(null);
  const pendingEntryFocus = useRef<string | null>(null);
  const [files, setFiles] = useState<Record<string, QueuedPhotoFile[]>>({});
  const [starterPhotos, setStarterPhotos] = useState<QueuedPhotoFile[]>([]);
  const [readingExif, setReadingExif] = useState(false);
  const readingExifRef = useRef(false);
  const [restored, setRestored] = useState(false);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  /** The pins in the send under way. They can't be changed until it ends, because their answers are already on the way. */
  const [inSend, setInSend] = useState<string[]>([]);
  const [showProblems, setShowProblems] = useState(false);
  /** Pins whose date box holds text that isn't saved, such as 02/30/2026. Their last good date must not be sent instead. */
  const [halfTypedDates, setHalfTypedDates] = useState<ReadonlySet<string>>(new Set());
  const markHalfTyped = useCallback((pinId: string, halfTyped: boolean) => setHalfTypedDates(old => {
    if (old.has(pinId) === halfTyped) return old;
    const next = new Set(old);
    if (halfTyped) next.add(pinId); else next.delete(pinId);
    return next;
  }), []);
  /** Why the last save failed. Stays beside its button until the next try, because the message on screen goes away. */
  const [failed, setFailed] = useState<{ from: 'send' | 'no activity'; message: string } | null>(null);
  /** Set once everything sent has to wait for signal. The form makes way for it, so nobody records the visit twice. */
  const [waitingFor, setWaitingFor] = useState<'phone' | 'tab' | null>(null);
  const waitingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (waitingFor) waitingRef.current?.focus(); }, [waitingFor]);
  /** When the complaint was checked, for "No activity found". Nobody has said until they pick a day. */
  const [checkedOn, setCheckedOn] = useState('');
  const [checkedProblem, setCheckedProblem] = useState('');
  /** Whether the phone kept the unsaved map pins. Null when there are none to keep. */
  const [kept, setKept] = useState<boolean | null>(null);
  /** Removed pins that Undo can still bring back. Each entry lets go of that pin's photos. */
  const removed = useRef(new Map<string | number, () => void>());
  const lookupRef = useRef<((latitude: number, longitude: number) => Promise<PickedPoint>) | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const sendBar = useToastClearance();
  const noActivityKey = useRef(generateSubmissionKey());
  const key = draftKey(complaint?.id);
  const { pins } = draft;
  /** The pin the app filled in from the complaint. Until something is answered it isn't kept as unsent work. */
  const [filled, setFilled] = useState<DraftPin | null>(null);
  /** A complaint marked Needs Pin has no spot to fill in, so it still gets the map. */
  const atComplaint = Boolean(complaint && complaint.latitude !== null && complaint.longitude !== null);
  const unanswered = pins.length === 1 && isUnanswered(pins[0]!, filled) && !files[pins[0]!.id]?.length;
  const choices = useQuery(locationChoicesQuery);
  const placed = placeForComplaint(pins, choices.data, complaint, draft.places);
  const problemAt = (pin: DraftPin, where = placed): PinProblem | null => {
    if (halfTypedDates.has(pin.id)) return { question: 'when', message: 'Fix the date before you save.' };
    if (halfTypedDates.has(appliedDateOf(pin.id))) return { question: 'appliedAt', message: 'Fix the date before you save.' };
    const answers = pinProblemAt(pin, files[pin.id]?.length ?? 0);
    if (answers) return answers;
    const address = addressProblem(pin, complaint);
    if (address) return { question: 'address', message: address };
    return where.get(pin.id)?.choice ? null : { question: 'location', message: 'Choose a location for this pin.' };
  };
  const problemWith = (pin: DraftPin, where = placed) => problemAt(pin, where)?.message ?? '';
  /** Pins that can't be saved yet. The save bar names the first before anyone taps Save. */
  const problems = new Map(pins.map(pin => [pin.id, problemAt(pin)]));
  const wrong = pins.filter(pin => problems.get(pin.id));
  const firstWrong = wrong[0];
  const readyCount = pins.length - wrong.length;

  // A new activity opens at its questions, rather than leaving the technician above the map.
  useEffect(() => {
    if (!openPin || pendingEntryFocus.current !== openPin) return;
    pendingEntryFocus.current = null;
    const frame = requestAnimationFrame(() => {
      const card = listRef.current?.querySelector<HTMLElement>(`[data-pin="${openPin}"]`);
      card?.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    });
    return () => cancelAnimationFrame(frame);
  }, [openPin]);

  // Pins stay on this phone until they're sent, so a closed tab doesn't lose the session.
  useEffect(() => {
    let saved: ActivityDraft | null = null;
    try { saved = readActivityDraft(window.localStorage.getItem(key)); } catch { /* storage blocked */ }
    if (saved) {
      setDraft(saved);
      setOpenPin(saved.pins[saved.pins.length - 1]?.id ?? '');
      if (saved.pins.length) setMapOpen(false);
      toast.info(restoredDraftMessage(saved.pins.length), { id: 'activity-draft' });
    } else {
      addComplaintPin();
    }
    setRestored(true);
    let current = true;
    loadDraftPhotos(key, saved?.pins.map(pin => pin.id) ?? [], other => window.localStorage.getItem(other) !== null)
      .then(found => {
        // Photos added while these were loading go after them.
        if (current) setFiles(added => ({ ...added, ...Object.fromEntries(Object.entries(found).map(([id, photos]) => [id, [...photos, ...(added[id] ?? []).filter(file => !photos.some(photo => photo.id === file.id))]])) }));
      })
      .catch(() => { if (current && saved) toast.warning('Could not check this phone for unsaved photos. Check each map pin before saving.'); });
    return () => { current = false; };
  }, [key]);
  useEffect(() => {
    if (!restored) return;
    let saved = false;
    // Reading `localStorage` itself fails in a browser that blocks storage.
    try { saved = saveActivityDraft(window.localStorage, key, unanswered ? { ...draft, pins: [] } : draft); } catch { /* storage blocked */ }
    setKept(draft.pins.length && !unanswered ? saved : null);
  }, [draft, restored, key, unanswered]);
  // Leaving the page ends every Undo: the pins it would restore belong to this page.
  useEffect(() => () => {
    // One at a time: sonner closes only one of several messages dismissed in the same frame.
    [...removed.current].forEach(([id, letGo], index) => { letGo(); setTimeout(() => toast.dismiss(id), index * 60); });
  }, []);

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

  const addPin = (point: { latitude: number; longitude: number }, seenNow = false, onCreated?: (pin: DraftPin) => void) => {
    const pin = { ...newPin(generateSubmissionKey(), point, new Date()), seenNow };
    setDraft(current => ({ ...current, pins: [...current.pins, pin] }));
    pendingEntryFocus.current = pin.id;
    setOpenPin(pin.id);
    setMapOpen(false);
    if (starterPhotos.length) {
      const selected = starterPhotos;
      setStarterPhotos([]);
      void attachPhotosToPin(pin, selected);
    }
    onCreated?.(pin);
    return pin.id;
  };

  /** Starts an entry at the complaint's own location. */
  const addComplaintPin = (focus = false) => {
    const pin = complaint && complaintPin(generateSubmissionKey(), complaint, new Date());
    if (!pin) return;
    setDraft(current => ({ ...current, pins: [...current.pins, pin] }));
    setFilled(pin);
    if (focus) pendingEntryFocus.current = pin.id;
    setOpenPin(pin.id);
    if (pin.crossStreet) return;
    void lookupCrossStreet({ data: { latitude: pin.latitude, longitude: pin.longitude } })
      .then(result => { if (result.crossStreet) fillAt(pin.id, pin, { crossStreet: result.crossStreet }); })
      .catch(() => {});
  };

  /** Start another entry without forcing a GPS reading or an answer. */
  const startAnother = () => {
    if (atComplaint) {
      addComplaintPin(true);
      return;
    }
    setMapOpen(true);
    requestAnimationFrame(() => {
      gpsButtonRef.current?.focus({ preventScroll: true });
      locationControlsRef.current?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    });
  };

  /** "Seen now" was true of the old spot, so it is worked out again. A date or time the technician entered stays. */
  const movePin = (id: string, latitude: number, longitude: number) => {
    const pin = pins.find(item => item.id === id);
    if (!pin) return;
    const moved = { latitude, longitude, location: '', crossStreet: '', zipCode: '', locationType: '', seenNow: false };
    change(id, moved);
    if (pin.pests.includes('Mosquitoes')) void checkSeenNow({ ...pin, ...moved });
  };

  /** Yes puts a moved pin back at the complaint's spot. No opens the map, so the pin can be moved. */
  const answerAddress = (pin: DraftPin, atAddress: 'Yes' | 'No') => {
    const spot = atAddress === 'Yes' && complaint && (pin.latitude !== complaint.latitude || pin.longitude !== complaint.longitude) ? complaintPin(pin.id, complaint, new Date()) : null;
    if (!spot) return change(pin.id, { atAddress });
    const { latitude, longitude, location, crossStreet, zipCode, locationType } = spot;
    const back = { latitude, longitude, location, crossStreet, zipCode, locationType, seenNow: false, atAddress };
    change(pin.id, back);
    if (pin.pests.includes('Mosquitoes')) void checkSeenNow({ ...pin, ...back });
  };

  /** Drops a pin where the phone is, or moves the pin given there. */
  const useMyLocation = async (moving?: string) => {
    setLocating(true);
    try {
      // A fresh reading each time: the technician may have walked to the next spot.
      const point = await captureDeviceGps({ maximumAge: 0 });
      if (!isInSf(point.latitude, point.longitude)) throw new Error(OUTSIDE_SF);
      // The phone is where the pin is, so it was seen now.
      const id = moving ?? addPin(point, true);
      if (moving) change(moving, { latitude: point.latitude, longitude: point.longitude, location: '', crossStreet: '', zipCode: '', locationType: '', seenNow: true, atAddress: 'No' });
      // Without a map (offline) the coordinates stand in for the address.
      const place = await lookupRef.current?.(point.latitude, point.longitude).catch(() => null);
      if (place) describe(id, place);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not find your location. Tap the map to drop a pin.');
    } finally {
      setLocating(false);
    }
  };

  /** A pin tapped on the map counts as seen now only when the phone is there. Without GPS the technician says. */
  const checkSeenNow = async (pin: DraftPin) => {
    const phone = await captureDeviceGps({ maximumAge: 0 }).catch(() => null);
    if (!phoneAtPin(pin, phone)) return;
    setDraft(current => ({ ...current, pins: current.pins.map(item => (item.id === pin.id && item.latitude === pin.latitude && item.longitude === pin.longitude ? { ...item, seenNow: true } : item)) }));
  };

  const removePin = (id: string) => {
    setDraft(current => ({ ...current, pins: current.pins.filter(pin => pin.id !== id) }));
    void deleteDraftPhotos((files[id] ?? []).map(file => file.id)).catch(() => {});
    setFiles(({ [id]: _removed, ...rest }) => rest);
  };

  /** Takes a pin off at once, with ten seconds to change your mind. Its photos stay on the phone until then. */
  const discardPin = (pin: DraftPin, index: number) => {
    const waiting = files[pin.id] ?? [];
    let settled = false;
    setDraft(current => ({ ...current, pins: current.pins.filter(item => item.id !== pin.id) }));
    setFiles(({ [pin.id]: _removed, ...rest }) => rest);
    const letGo = () => {
      if (settled) return;
      settled = true;
      removed.current.delete(id);
      void deleteDraftPhotos(waiting.map(file => file.id)).catch(() => {});
    };
    const id = toast(`Pin ${index + 1} removed.`, {
      duration: 10_000,
      onAutoClose: letGo,
      onDismiss: letGo,
      action: {
        label: 'Undo',
        onClick: () => {
          if (settled) return;
          settled = true;
          removed.current.delete(id);
          setDraft(current => ({ ...current, pins: putPinBack(current.pins, pin, index) }));
          if (waiting.length) setFiles(current => ({ ...current, [pin.id]: waiting }));
          setOpenPin(pin.id);
        },
      },
    });
    removed.current.set(id, letGo);
  };

  const removeWaitingPhoto = (pinId: string, fileId: string) => {
    void deleteDraftPhotos([fileId]).catch(() => {});
    setFiles(current => ({ ...current, [pinId]: (current[pinId] ?? []).filter(file => file.id !== fileId) }));
  };

  const attachPhotosToPin = async (pin: DraftPin, added: QueuedPhotoFile[]) => {
    const captures = added.map(file => photoExifDateTime(file.exif ?? {})).filter((value): value is string => Boolean(value));
    const captureAt = captures.find(value => Date.parse(value) <= Date.now()) ?? null;
    const exifPoints = added.map(file => photoExifPoint(file.exif ?? {})).filter((value): value is NonNullable<typeof value> => Boolean(value));
    const point = exifPoints.find(value => isInSf(value.latitude, value.longitude)) ?? null;
    if (captures.length && !captureAt) toast.warning('The photo capture time is in the future, so it was not used.');
    if (exifPoints.length && !point) toast.warning('The photo location is outside San Francisco, so it was not used.');
    setFiles(current => ({ ...current, [pin.id]: [...(current[pin.id] ?? []), ...added] }));
    if (captureAt || point) {
      setDraft(current => ({
        ...current,
        pins: current.pins.map(item => {
          if (item.id !== pin.id) return item;
          const next = { ...item };
          if (captureAt) {
            next.dateObserved = captureAt.slice(0, 10);
            if (next.pesticideOnly) next.appliedAt = captureAt;
            else { next.seenTime = captureAt.slice(11, 16); next.seenNow = false; }
          }
          if (point) {
            next.latitude = point.latitude;
            next.longitude = point.longitude;
            next.location = '';
            next.crossStreet = '';
            next.zipCode = '';
            next.locationType = '';
            next.place = '';
            if (complaint) next.atAddress = point.latitude === complaint.latitude && point.longitude === complaint.longitude ? 'Yes' : 'No';
          }
          return next;
        }),
      }));
      if (point) {
        const coordinates = point;
        void lookupRef.current?.(coordinates.latitude, coordinates.longitude)
          .then(found => describe(pin.id, found))
          .catch(() => {});
      }
      toast.info(point && captureAt ? 'Location and date/time filled from photo details. Check them before saving.' : point ? 'Location filled from photo details. Check it before saving.' : 'Date and time filled from photo details. Check them before saving.');
    }
    for (const waiting of added) {
      try { await saveDraftPhoto(key, pin.id, waiting); }
      catch { toast.warning('This phone could not store the photo. Keep this page open until you save.', { id: 'draft-photo' }); }
    }
  };

  const readPhotoFiles = async (picked: File[]) => Promise.all(picked.map(async file => {
    const queued = createQueuedPhotoFile(file);
    try { queued.exif = await readPhotoExif(file); }
    catch { queued.exif = {}; toast.warning(`Photo saved without readable EXIF: ${file.name}`); }
    return queued;
  }));

  const addPhotos = async (pin: DraftPin, chosen: FileList | null) => {
    if (readingExifRef.current) return;
    const room = MAX_PHOTOS - pin.photos.length - (files[pin.id]?.length ?? 0);
    const picked = Array.from(chosen ?? []);
    const valid = picked.filter(file => file.size <= MAX_FILE_BYTES).slice(0, Math.max(0, room));
    if (valid.length < picked.length) toast.error(`Some photos were skipped. The limit is ${MAX_PHOTOS} per pin, 10 MB each.`);
    if (!valid.length) return;
    readingExifRef.current = true;
    setReadingExif(true);
    try { await attachPhotosToPin(pin, await readPhotoFiles(valid)); }
    finally {
      readingExifRef.current = false;
      setReadingExif(false);
    }
  };

  const startWithPhotos = async (chosen: FileList | null) => {
    if (readingExifRef.current || starterPhotos.length) return;
    const picked = Array.from(chosen ?? []);
    const valid = picked.filter(file => file.size <= MAX_FILE_BYTES).slice(0, MAX_PHOTOS);
    if (valid.length < picked.length) toast.error(`Some photos were skipped. The limit is ${MAX_PHOTOS} per activity, 10 MB each.`);
    if (!valid.length) return;
    readingExifRef.current = true;
    setReadingExif(true);
    try {
      const added = await readPhotoFiles(valid);
      const point = added.map(file => photoExifPoint(file.exif ?? {})).find(value => value && isInSf(value.latitude, value.longitude));
      if (point) {
        addPin(point, false, pin => { void attachPhotosToPin(pin, added); });
      } else {
        setStarterPhotos(added);
        toast.info('Photo selected. Tap the map to choose where it was taken.');
      }
    } finally {
      readingExifRef.current = false;
      setReadingExif(false);
    }
  };

  /** Saves now, or keeps it to sync later: on the phone, or only in this tab if the phone won't store it. */
  const saveOrQueue = async (submissionKey: string, payload: OfflineActivityAreaPayload, waiting: QueuedPhotoFile[], weakSignal = false) => {
    const queue = async () => {
      const stored = await enqueueActivityArea({ submissionKey, complaintId: complaint?.id ?? '', complaintNumber: complaint?.complaintId, files: waiting, payload });
      return stored ? 'on phone' as const : 'in tab' as const;
    };
    if (!isOnline || weakSignal) return queue();
    try {
      const photos = [...payload.photos];
      const photoExif = [...(payload.photoExif ?? [])];
      const save = async () => {
        for (const file of waiting) {
          const photoUrl = (await uploadFile({ data: file.blob, filename: file.filename })).fileUrl;
          photos.push({ url: photoUrl, filename: file.filename });
          photoExif.push({ photoUrl, filename: file.filename, metadata: file.exif ?? {} });
        }
        return addActivityArea({ data: { ...payload, photos, photoExif, submissionKey } });
      };
      // With a weak signal this can hang, so it waits on the phone instead.
      const { deduplicated, alertFailed } = await sendNow(submissionKey, save, SEND_WAIT_MS + waiting.length * PHOTO_WAIT_MS);
      if (alertFailed) toast.warning(ALERT_FAILED, { id: 'mosquito-alert-failed', duration: Infinity });
      return deduplicated ? 'sent before' as const : 'sent' as const;
    } catch (error) {
      if (isOfflineOrNetworkError(error, isOnline)) return queue();
      throw error;
    }
  };

  const refresh = () => Promise.all(['complaints', 'activityMap', 'review', 'locations', 'mosquitoReports', 'baiting'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));

  const send = async () => {
    setFailed(null);
    let where = placed;
    setInSend(pins.map(pin => pin.id));
    if (isOnline && !choices.data && !pins.some(pin => problemWith(pin))) {
      // The list may still be loading. Wait for it, so the technician chooses instead of a supervisor.
      setSending(true);
      const list = await Promise.race([
        queryClient.fetchQuery(locationChoicesQuery).catch(() => undefined),
        new Promise<undefined>(resolve => { setTimeout(resolve, LIST_WAIT_MS); }),
      ]);
      where = placeForComplaint(pins, list, complaint, draft.places);
    }
    const unready = pins.filter(pin => problemWith(pin, where));
    const problem = unready[0];
    if (problem) {
      setSending(false);
      setInSend([]);
      setShowProblems(true);
      setOpenPin(problem.id);
      toast.error(atComplaint && pins.length === 1 ? problemWith(problem, where) : sendProblemMessage(pins.indexOf(problem) + 1, problemWith(problem, where), unready.length - 1), { id: SEND_MESSAGE });
      requestAnimationFrame(() => {
        const card = listRef.current?.querySelector<HTMLElement>(`[data-pin="${problem.id}"]`);
        const question = problemAt(problem, where)?.question;
        const asked = card?.querySelector<HTMLElement>(`[data-question="${question}"]`);
        // The message is beside the question, so focus on its first answer lets a screen reader read both.
        (asked && answerIn(asked) || card?.querySelector<HTMLElement>('button[aria-expanded]'))?.focus({ preventScroll: true });
        // A sign can be far down its list, so scroll to the sign.
        (asked?.querySelector('li[data-answer-here]') ?? asked ?? card)?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      });
      return;
    }
    setSending(true);
    // Settle every pin's location now. Pins leave the draft as they save, and the rest may share a new location with them.
    const locations = new Map(pins.map(pin => [pin.id, placePayload(where.get(pin.id)?.choice ?? '', pins, draft.places)]));
    const made = [...locations.values()].flatMap(({ newLocation }) => (newLocation ? [[newLocation.key, newLocation] as const] : []));
    setDraft(current => ({
      ...current,
      pins: current.pins.map(pin => ({ ...pin, place: where.get(pin.id)?.choice ?? pin.place })),
      places: { ...current.places, ...Object.fromEntries(made) },
    }));
    let queued = 0;
    let onlyInTab = false;
    let saved = 0;
    const sentBefore: number[] = [];
    try {
      for (const pin of pins) {
        // Once one has to wait, the rest do too, instead of each timing out in turn.
        const waited = await saveOrQueue(pin.id, pinPayload(pin, draft.groupKey, complaint?.id, locations.get(pin.id), files[pin.id]?.length ?? 0), files[pin.id] ?? [], queued > 0);
        if (waited === 'on phone' || waited === 'in tab') queued += 1;
        else saved += 1;
        if (waited === 'sent before') sentBefore.push(pins.indexOf(pin) + 1);
        if (waited === 'in tab') onlyInTab = true;
        // Saved pins leave the draft right away, so a failure later on never sends them twice.
        removePin(pin.id);
      }
      if (queued) setWaitingFor(onlyInTab ? 'tab' : 'phone');
      else {
        toast.success(LOG_ACTIVITY_COPY.saved, { id: SEND_MESSAGE });
        setMapOpen(true);
        setOpenPin('');
      }
      // The next pins are a new group. Any added while these were sending stay.
      setDraft(current => ({ ...current, groupKey: generateSubmissionKey() }));
      onDone(queued > 0);
    } catch (error) {
      const left = pins.length - saved - queued;
      const message = `${saved + queued ? `${partialSaveMessage(saved + queued, left, onlyInTab)} ` : ''}${error instanceof Error ? error.message : 'Could not save this activity.'}`;
      toast.error(message, { id: SEND_MESSAGE });
      setFailed({ from: 'send', message });
    } finally {
      // An earlier try got through without this phone hearing back, so the server kept those answers.
      if (sentBefore.length) toast.warning(`Pin ${sentBefore.join(', ')} was already saved by an earlier try. Your later changes were not saved. Tell a supervisor if they need to be corrected.`, { duration: 15_000 });
      setSending(false);
      setInSend([]);
      void refresh();
    }
  };

  const recordNoActivity = async () => {
    if (!complaint) return;
    setFailed(null);
    setSending(true);
    try {
      const { latitude, longitude, loggedAt } = newPin('', { latitude: complaint.latitude ?? 0, longitude: complaint.longitude ?? 0 }, new Date());
      const hasPin = complaint.latitude !== null && complaint.longitude !== null;
      const waited = await saveOrQueue(noActivityKey.current, {
        complaintId: complaint.id, groupKey: noActivityKey.current, loggedAt, dateObserved: checkedOn, noActivityObserved: true,
        location: complaint.address || 'Complaint address', crossStreet: complaint.crossStreet || undefined, zipCode: complaint.zipCode || undefined,
        ...(hasPin ? { latitude, longitude } : {}), signsObserved: [], photos: [],
      }, []);
      if (waited === 'on phone' || waited === 'in tab') setWaitingFor(waited === 'in tab' ? 'tab' : 'phone');
      else toast.success('No activity found saved.');
      noActivityKey.current = generateSubmissionKey();
      onDone(waited === 'on phone' || waited === 'in tab');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save this.';
      toast.error(message);
      setFailed({ from: 'no activity', message });
    } finally {
      setSending(false);
      void refresh();
    }
  };

  // Pins added while the others were sending still need the form.
  if (waitingFor && (pins.length === 0 || unanswered)) {
    return (
      <div className="w-full pb-2xl">
        <Button type="button" variant="ghost" className="-ml-3 mb-sm min-h-tap font-label text-label-md" onClick={onCancel}>
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />{backLabel}
        </Button>
        <Card className="space-y-md p-lg sm:p-xl">
          <h1 ref={waitingRef} tabIndex={-1} className="outline-none font-headline text-headline-md tracking-tight sm:text-headline-lg">{waitingFor === 'phone' ? 'Saved on this phone' : 'Not saved on this phone'}</h1>
          <p className="font-body text-body-md">{waitingFor === 'phone' ? 'It will sync with the staff app when signal returns.' : 'Keep this tab open until it syncs, or it will be lost.'}</p>
          <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={() => { setWaitingFor(null); setShowProblems(false); if (!pins.length) addComplaintPin(); }}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />Log more activity
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full pb-2xl">
      <Button type="button" variant="ghost" className="-ml-3 mb-sm min-h-tap font-label text-label-md" onClick={onCancel}>
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />{backLabel}
      </Button>
      <header className="mb-lg">
        <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Log activity</h1>
        <p className="mt-xs font-body text-body-sm tabular-nums text-muted-foreground">
          {complaint && !atComplaint ? `Complaint ${complaint.complaintId} · ${complaint.address}. ` : ''}{LOG_ACTIVITY_COPY.intro}
        </p>
      </header>

      {!isOnline && (
        <Banner icon={WifiOff} className="mb-lg">
          {LOG_ACTIVITY_COPY.noSignal}
        </Banner>
      )}

      <div className="min-[840px]:grid min-[840px]:grid-cols-12 min-[840px]:items-start min-[840px]:gap-xl">
        <div className="min-[840px]:col-span-5">
          {complaint && atComplaint ? <ComplaintPlace complaint={complaint} /> : <section ref={locationControlsRef} aria-label="Add a location" className="scroll-mt-20 space-y-md rounded-lg border border-border bg-surface p-md sm:p-lg">
            {pins.length === 0 && <h2 className="font-headline text-headline-sm">Start with a location</h2>}
            <Button ref={gpsButtonRef} type="button" className="h-14 w-full font-label text-label-lg" onClick={() => void useMyLocation()} disabled={locating || sending}>
              {locating ? <Spinner className="size-5" /> : <Crosshair className="mr-2 h-5 w-5" aria-hidden="true" />}
              {locating ? 'Finding you…' : 'Use my location'}
            </Button>
            {pins.length === 0 && (
              <div className="space-y-sm rounded-md border border-border bg-secondary p-md sm:p-lg">
                <p className="font-label text-label-md text-secondary-foreground">Or start with a photo</p>
                <p className="font-body text-body-sm text-secondary-foreground">
                  A photo with San Francisco GPS details can place the pin; otherwise, choose the spot on the map.
                </p>
                <div className="flex flex-wrap gap-2">
                  <FileButton accept="image/*" multiple busy={readingExif} disabled={sending || starterPhotos.length > 0} onFiles={startWithPhotos}>
                    {readingExif ? 'Reading photo details…' : 'Upload photo first'}
                  </FileButton>
                  <FileButton accept="image/*" capture="environment" busy={readingExif} disabled={sending || starterPhotos.length > 0} onFiles={startWithPhotos}>
                    {readingExif ? 'Reading photo details…' : 'Take photo first'}
                  </FileButton>
                </div>
                {starterPhotos.length > 0 && (
                  <div className="space-y-xs" role="status">
                    <p className="font-body text-body-sm">{plural(starterPhotos.length, 'photo')} selected. Tap the map where it was taken to add the photo to that activity.</p>
                    <Button type="button" variant="ghost" className="min-h-tap px-2 font-label text-label-sm" onClick={() => setStarterPhotos([])}>Clear selected photos</Button>
                  </div>
                )}
              </div>
            )}
            {pins.length > 0 && (
              <button type="button" aria-expanded={mapOpen} aria-controls="activity-location-map" className="flex min-h-12 w-full items-center justify-between gap-2 rounded border border-input px-md text-left font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[840px]:hidden" onClick={() => setMapOpen(value => !value)}>
                <span className="flex items-center gap-2"><MapPin className="h-5 w-5 text-primary" aria-hidden="true" />{mapOpen ? 'Hide map' : 'Choose on map'}</span>
                <ChevronDown className={`h-5 w-5 shrink-0 ${mapOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            )}
            {/* Keep the map mounted for GPS address lookup, even when its controls are folded on phones. */}
            <div id="activity-location-map" className={pins.length > 0 && !mapOpen ? 'hidden min-[840px]:block' : ''}>
              {restored && (
                <LocationPicker
                  center={complaint}
                  autoLocate={!complaint}
                  lookupRef={lookupRef}
                  pins={pins.map((pin, index) => ({ id: pin.id, label: String(index + 1), latitude: pin.latitude, longitude: pin.longitude, locked: inSend.includes(pin.id) }))}
                  onPinAdd={(latitude, longitude) => addPin({ latitude, longitude })}
                  onPinMove={movePin}
                  onPinDescribe={describe}
                  hint="Tap the map to add a location. Drag a pin to move it."
                />
              )}
            </div>
            {starterPhotos.length > 0 && (
              <p className="font-body text-body-sm text-muted-foreground">
                This photo has no usable San Francisco GPS location. Tap the map where it was taken; the photo will stay with the activity.
              </p>
            )}
          </section>}
        </div>

        <div className="mt-5 min-[840px]:col-span-7 min-[840px]:mt-0">
          {/* Only where the pins get their own column. Without it that half of the screen looks broken. */}
          {pins.length === 0 && !atComplaint && <EmptyState className="hidden min-[840px]:flex">No pins yet. Each pin you add shows here, with its questions.</EmptyState>}
          {pins.length > 0 && (
            <section aria-labelledby="pins-heading">
              <div className="mb-sm flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="pins-heading" className="font-headline text-headline-sm tabular-nums">{atComplaint && pins.length === 1 ? 'What you saw' : mapPinsHeading(pins.length)}</h2>
                <p className="font-label text-label-sm tabular-nums text-muted-foreground" aria-live="polite">{readyCount} of {pins.length} ready to save</p>
              </div>
              <ol ref={listRef} className="space-y-md">
                {pins.map((pin, index) => (
                  <li key={pin.id} data-pin={pin.id} className="scroll-mt-20 rounded-lg border bg-surface">
                    <PinCard
                      halfTypedDate={halfTypedDates.has(pin.id) || halfTypedDates.has(appliedDateOf(pin.id))} onHalfTypedDate={markHalfTyped}
                      pin={pin}
                      title={pinHeading(pin, complaint)}
                      number={index + 1}
                      open={openPin === pin.id}
                      locked={inSend.includes(pin.id)}
                      problem={showProblems ? problems.get(pin.id) ?? null : null}
                      ready={!problems.get(pin.id)}
                      place={placed.get(pin.id)}
                      listLoaded={Boolean(choices.data)}
                      pins={pins}
                      places={draft.places}
                      waitingPhotos={files[pin.id] ?? []}
                      onToggle={() => setOpenPin(openPin === pin.id ? '' : pin.id)}
                      onChange={next => {
                        change(pin.id, next);
                        if (next.pests?.includes('Mosquitoes') && !pin.pests.includes('Mosquitoes') && !pin.seenNow) void checkSeenNow(pin);
                      }}
                      // Not while sending: Undo could bring back a pin that has just been sent.
                      hideRemove={unanswered}
                      onRemove={sending ? undefined : () => discardPin(pin, index)}
                      onPhotos={chosen => void addPhotos(pin, chosen)}
                      onRemoveWaitingPhoto={fileId => removeWaitingPhoto(pin.id, fileId)}
                      address={complaint && asksAddress(pin, complaint) && (
                        <Question ask="address" problem={showProblems ? problemAt(pin) : null} label="Is it right at this address?" hint={`The map point came with the complaint: ${complaint.address}.`}>
                          <ChoiceChips name="Is it right at this address?" options={['Yes', 'No'] as const} value={pin.atAddress || null} onChange={answer => answerAddress(pin, answer)} />
                          {pin.atAddress === 'No' && !inSend.includes(pin.id) && (
                            <div className="space-y-md pt-sm">
                              <Described><Button type="button" variant="outline" data-answer-here className="min-h-tap w-full font-label text-label-md" onClick={() => void useMyLocation(pin.id)} disabled={locating}>
                                {locating ? <Spinner /> : <Crosshair className="mr-2 h-4 w-4" aria-hidden="true" />}
                                {locating ? 'Finding you…' : 'Use my location'}
                              </Button></Described>
                              <LocationPicker
                                lookupRef={lookupRef}
                                pins={[{ id: pin.id, label: String(index + 1), latitude: pin.latitude, longitude: pin.longitude }]}
                                onPinAdd={(latitude, longitude) => { movePin(pin.id, latitude, longitude); return pin.id; }}
                                onPinMove={movePin}
                                onPinDescribe={describe}
                                hint="Stand at the spot and tap Use my location. Or tap the map, or drag the pin."
                              />
                              <p role="status" className="font-body text-body-sm">{pin.latitude === complaint.latitude && pin.longitude === complaint.longitude ? 'The pin is still at the complaint’s address.' : `Pin moved to ${pinTitle(pin)}.`}</p>
                            </div>
                          )}
                        </Question>
                      )}
                    />
                  </li>
                ))}
              </ol>
            </section>
          )}

          {atComplaint && pins.length === 0 && (
            <Button type="button" variant="outline" className="my-md min-h-tap w-full font-label text-label-md sm:w-auto" onClick={() => addComplaintPin(true)} disabled={sending}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />Log activity here
            </Button>
          )}
          {complaint && (pins.length === 0 || unanswered) && (
            <div className="flex flex-wrap items-center justify-between gap-md rounded-lg border bg-surface p-lg mt-md">
              <div className="min-w-0 space-y-xs">
                <p className="font-body text-body-sm text-muted-foreground">Checked this complaint and found nothing?</p>
                {failed?.from === 'no activity' && <p className="font-body text-body-sm font-medium text-destructive">Not saved. {failed.message}</p>}
              </div>
              <AlertDialog onOpenChange={() => { setCheckedOn(''); setCheckedProblem(''); }}>
                <AlertDialogTrigger asChild><Button type="button" variant="outline" className="min-h-tap font-label text-label-md" disabled={sending}>No activity found</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Record that no activity was found?</AlertDialogTitle>
                    <AlertDialogDescription>{complaint.status === 'Closed' ? 'The complaint stays Closed.' : 'The complaint’s status changes to No Activity.'}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <Field label="Date checked" htmlFor="date-checked" error={checkedProblem}>
                    <ChoiceChips name="Date checked" options={['Today', 'Yesterday'] as const} value={checkedOn === localDay(Date.now()) ? 'Today' : checkedOn === dayBefore(Date.now()) ? 'Yesterday' : null} onChange={day => { setCheckedOn(day === 'Today' ? localDay(Date.now()) : dayBefore(Date.now())); setCheckedProblem(''); }} />
                    <DatePicker id="date-checked" className={fieldInputClass} value={checkedOn ? parse(checkedOn, 'yyyy-MM-dd', new Date()) : undefined} aria-invalid={Boolean(checkedProblem)} onChange={date => { setCheckedOn(date ? format(date, 'yyyy-MM-dd') : ''); setCheckedProblem(''); }} />
                  </Field>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={event => {
                      const problem = !checkedOn ? 'Pick the day you checked.' : checkedOn > localDay(Date.now()) ? 'This date is in the future.' : '';
                      if (!problem) { void recordNoActivity(); return; }
                      event.preventDefault();
                      setCheckedProblem(problem);
                    }}>No activity found</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
      </div>

      {pins.length > 0 && (
        <div ref={sendBar} className="fixed left-[var(--nav-rail-w,0px)] right-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-surface px-lg py-md pb-[calc(0.75rem_+_max(0px,env(safe-area-inset-bottom)_-_var(--bottom-nav-h,0px)))]">
          <div className="sm:flex sm:items-center sm:justify-between sm:gap-lg">
            <div className="mb-sm space-y-xs text-center sm:mb-0 sm:text-left">
              {kept !== null && (
                <p className="flex items-center justify-center gap-1 font-label text-label-sm font-semibold sm:justify-start">
                  {kept
                    ? <span className="inline-flex items-center gap-1 text-success"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />Saved on this phone</span>
                    : <span className="text-destructive">Not saved on this phone. Keep this page open until you send.</span>}
                </p>
              )}
              {failed?.from === 'send' && <p className="font-label text-label-sm font-semibold text-destructive">Not sent. {failed.message}</p>}
              {readingExif && <p role="status" className="font-label text-label-sm text-muted-foreground">Reading photo metadata…</p>}
              {firstWrong && !sending && (
                <p id="send-needs" className="font-label text-label-sm tabular-nums text-muted-foreground">
                  <span className="font-semibold text-foreground">Not ready to save.</span> {atComplaint && pins.length === 1 ? problemWith(firstWrong) : sendProblemMessage(pins.indexOf(firstWrong) + 1, problemWith(firstWrong), wrong.length - 1)}
                </p>
              )}
            </div>
            <div className={`grid gap-2 sm:shrink-0 ${unanswered ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {!unanswered && (
                <Button type="button" variant="outline" className="min-h-12 whitespace-normal px-2 font-label text-label-md sm:px-md" onClick={startAnother} disabled={sending || locating}>
                  <Plus className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />Add another activity
                </Button>
              )}
              {/* Never disabled for a missing answer: a tap takes the technician to it. */}
              <Button type="button" variant={firstWrong ? 'outline' : 'default'} className={`min-h-12 whitespace-normal px-2 font-label text-label-md tabular-nums sm:px-md ${firstWrong ? 'border-primary text-primary' : ''}`} aria-describedby={firstWrong && !sending ? 'send-needs' : undefined} onClick={() => void send()} disabled={sending || readingExif}>
                {sending ? <Spinner /> : <Save className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                {sending ? LOG_ACTIVITY_COPY.saving : firstWrong ? 'Submit' : LOG_ACTIVITY_COPY.save}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Where the activity goes: the complaint's own location, filled in for the technician. */
function ComplaintPlace({ complaint }: { complaint: ComplaintSummary }) {
  const details = [complaint.crossStreet && `Near ${complaint.crossStreet}`, complaint.zipCode && `ZIP ${complaint.zipCode}`, complaint.locationType, complaint.facilityName].filter(Boolean);
  return (
    <Card asChild className="p-lg">
      <section aria-labelledby="complaint-place" className="flex items-start gap-md">
        <MapPin className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 space-y-xs">
          <h2 id="complaint-place" className="font-headline text-headline-sm">Location</h2>
          <p className="break-words font-body text-body-md font-medium">{complaint.address}</p>
          {details.map(detail => <p key={detail} className="break-words font-body text-body-sm text-muted-foreground">{detail}</p>)}
          <p className="font-body text-body-sm text-muted-foreground">Filled in from complaint {complaint.complaintId}.</p>
        </div>
      </section>
    </Card>
  );
}

/** The questions for one pest. */
function PestSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 border-t pt-md sm:rounded-lg sm:border sm:p-3">
      <div>
        <h3 className="font-label text-label-lg font-semibold">{title}</h3>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** A question on a pin. Its message shows right under it, and Send can find it by name. */
function Question({ ask, problem, ...field }: { ask: PinQuestion; problem: PinProblem | null } & FieldProps) {
  return <div data-question={ask} className="scroll-mt-20"><Field {...field} error={problem?.question === ask ? problem.message : undefined} /></div>;
}

/** Where to put focus in a question: the part that is marked as missing, an empty box for an amount, or the first answer. */
function answerIn(question: HTMLElement): HTMLElement | null {
  const marked = question.querySelector<HTMLElement>('[data-answer-here]');
  if (marked?.matches('input, button')) return marked;
  const inside = marked?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]');
  if (inside) return inside;
  const controls = [...question.querySelectorAll<HTMLInputElement>('input, select, button')];
  const empty = question.dataset.question === 'pesticideUsed' && controls.find(control => control.tagName !== 'BUTTON' && !control.value);
  return empty || controls[0] || null;
}

function PesticideApplicationSection({ pin, problem, id, onChange }: { pin: DraftPin; problem: PinProblem | null; id: (name: string) => string; onChange: (next: Partial<DraftPin>) => void }) {
  const backdated = isBackdated(pin);
  const pickProducts = (next: string[]) => onChange({ pesticides: PESTICIDE_CHOICES.filter(item => next.includes(item)).map(item => pin.pesticides.find(used => used.product === item) ?? newPesticide(item, [], 0)) });
  return (
    <PestSection title="Pesticide application" note="Saved with the location in the PUR Log.">
      <Question ask="pesticides" problem={problem} label="Which products did you apply?" hint="Choose each product.">
        <MultiChips name="Which products did you apply?" options={PESTICIDE_CHOICES} value={pin.pesticides.map(item => item.product)} onChange={pickProducts} />
      </Question>
      {pin.pesticides.map(item => {
        const missing = problem?.question === 'pesticideUsed' && pesticideProblem([item]) === problem.message;
        return <div key={item.product} data-question={missing ? 'pesticideUsed' : undefined} role="group" aria-label={item.product} className="scroll-mt-20 space-y-4">
          <PesticideFields item={item} id={id(`application-${PESTICIDE_CHOICES.indexOf(item.product)}`)} onChange={next => onChange({ pesticides: pin.pesticides.map(used => used.product === item.product ? { ...used, ...next } : used) })} />
          {missing && <p role="alert" className="text-label-sm font-medium text-destructive">{problem.message}</p>}
        </div>;
      })}
      {/* Only the time: the day is "Date applied" above, so the two can't disagree. */}
      {backdated && <Question ask="appliedAt" problem={problem} label="Time applied" htmlFor={id('applied-at')}>
        <Input id={id('applied-at')} type="time" className={`${fieldInputClass} w-auto min-w-[7.5rem]`} value={appliedOnDay(pin) ? clockOf(pin.appliedAt) : ''} onChange={event => onChange({ appliedAt: appliedAtOn(pin.dateObserved, event.target.value) })} />
      </Question>}
    </PestSection>
  );
}

function SpotField({ pin, problem, onChange }: { pin: DraftPin; problem: PinProblem | null; onChange: (next: Partial<DraftPin>) => void }) {
  return (
    <Question ask="spot" problem={problem} label="Where exactly?" hint={`${LOG_ACTIVITY_COPY.pestecVisible} Choose every corner that applies at an intersection, or the side of the street mid-block.`}>
      <MultiChips name="Corner or side of the street" options={STREET_SIDES} value={pin.sides} onChange={sides => onChange(pickSides(pin, sides))} />
      <Input aria-label="Describe the spot" className={fieldInputClass} value={pin.exactSpot} maxLength={200} placeholder="Example: in front of the bus stop" onChange={event => onChange({ exactSpot: event.target.value })} />
    </Question>
  );
}

function PinCard({ pin, title, number, open, locked, problem, ready, place, listLoaded, pins, places, waitingPhotos, address, hideRemove, onToggle, onChange, halfTypedDate, onHalfTypedDate, onRemove, onPhotos, onRemoveWaitingPhoto }: {
  pin: DraftPin;
  /** The address, unless the page already shows it. */
  title: string;
  number: number;
  open: boolean;
  /** Being sent, so its answers can be read but not changed. */
  locked: boolean;
  /** What still needs an answer, once Send has been tried. */
  problem: PinProblem | null;
  /** All required answers and the location have been provided. */
  ready: boolean;
  /** `settled` when the complaint already says which location it is, so there is nothing to choose. */
  place: (PinPlace & { settled: boolean }) | undefined;
  listLoaded: boolean;
  pins: DraftPin[];
  places: ActivityDraft['places'];
  waitingPhotos: QueuedPhotoFile[];
  /** Asks whether the complaint's map point is right, for something out on the street. */
  address?: ReactNode;
  onToggle: () => void;
  onChange: (next: Partial<DraftPin>) => void;
  /** The date box holds something that isn't a date. Its words live only in the box, so a closed card keeps its questions. */
  halfTypedDate: boolean;
  onHalfTypedDate: (pinId: string, halfTyped: boolean) => void;
  /** Nothing is answered yet, so there is nothing to remove. */
  hideRemove: boolean;
  /** Left out while the pins are being sent. */
  onRemove?: () => void;
  onPhotos: (files: FileList | null) => void;
  onRemoveWaitingPhoto: (id: string) => void;
}) {
  const has = (pest: DraftPin['pests'][number]) => pin.pests.includes(pest);
  const appliedHalfTyped = useCallback((value: boolean) => onHalfTypedDate(appliedDateOf(pin.id), value), [onHalfTypedDate, pin.id]);
  const signs = has('Rats') ? pin.signs : [];
  const rodentOptions = [...FIELD_RODENT_SIGNS, ...pin.signs.filter(sign => !FIELD_RODENT_SIGNS.some(option => option === sign))];
  const level = highestSignLevel(signs, pin.signLevels) ?? (has('Mosquitoes') ? pin.mosquitoLevel : '');
  const photoCount = pin.photos.length + waitingPhotos.length;
  const summary = [seenLabel(pin), pin.pesticideOnly ? 'Pesticide application' : pin.pests.map(pest => ACTIVITY_LABELS[pest as keyof typeof ACTIVITY_LABELS] ?? (pest === 'Other pest' ? pin.otherPest.trim() || 'Other' : pest)).join(', '), signs.map(sign => RODENT_SIGN_LABELS[sign as keyof typeof RODENT_SIGN_LABELS] ?? sign).join(', '), photoCount ? plural(photoCount, 'photo') : ''].filter(Boolean).join(' · ');
  const id = (name: string) => `${name}-${pin.id}`;
  const toTreat = isToTreat(pin);
  const photoNeeded = isFailedBasin(pin);
  return (
    <>
      <div className="flex items-center gap-1 p-sm">
        <button type="button" aria-expanded={open} aria-controls={id('pin')} onClick={onToggle} className="flex min-h-tap min-w-0 flex-1 items-center gap-md rounded px-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted font-label text-label-md font-semibold tabular-nums">{number}</span>
          <span className="min-w-0 flex-1">
            <span className="block break-words font-label text-label-md font-semibold">{title}</span>
            {!locked && <span className={`flex items-center gap-1 font-label text-label-sm ${ready ? 'text-success' : 'text-muted-foreground'}`}>{ready && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}{ready ? 'Ready to save' : 'Needs answers'}</span>}
            <span className="block break-words font-label text-label-sm tabular-nums text-muted-foreground">{locked ? 'Saving… You can’t change this map pin now.' : summary}</span>
          </span>
          {level && <Badge tone={levelTone(level)}>{level}</Badge>}
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {!hideRemove && <PlainTooltip label={!onRemove ? 'Cannot remove while sending' : 'Remove pin'} wrapDisabled={!onRemove}>
          <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground" onClick={onRemove} disabled={!onRemove} aria-label={`Remove pin ${number}`}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </PlainTooltip>}
      </div>
      {problem && !open && <p role="alert" className="px-4 pb-3 text-xs font-medium text-destructive">{problem.message}</p>}
      {(open || halfTypedDate) && (
        <fieldset id={id('pin')} hidden={!open} disabled={locked} className="min-w-0 space-y-4 border-t p-md sm:p-4 disabled:opacity-60">
          <Question ask="pests" problem={problem} label="What are you recording?" hint="Choose one.">
            <ChoiceChips name="What are you recording?" options={ACTIVITY_CHOICES} value={pin.pesticideOnly ? 'Pesticide application' : pin.pests.includes('Rats') ? 'Rodent activity' : null} onChange={choice => onChange(changeRecording(pin, choice === 'Pesticide application'))} />
          </Question>
          <WhenSeen pin={pin} problem={problem} id={id} onChange={onChange} onHalfTypedDate={onHalfTypedDate} />
          {pin.pesticideOnly && <PesticideApplicationSection pin={pin} problem={problem} id={id} onChange={onChange} />}
          <Question ask="photos" problem={problem} label={`Photos${photoNeeded ? '' : ' (optional)'}`} htmlFor={id('photos-upload')} hint="When available, a photo’s GPS location and capture date/time fill in automatically. Check them before saving.">
            <div className="flex flex-wrap gap-2">
              <FileButton id={id('photos-upload')} accept="image/*" multiple onFiles={onPhotos}>Upload photo</FileButton>
              <FileButton id={id('photos-camera')} accept="image/*" capture="environment" onFiles={onPhotos}>Take a photo</FileButton>
            </div>
            {photoCount > 0 && (
              <ul className="flex flex-wrap gap-sm">
                {pin.photos.map(photo => <PhotoRow key={photo.url} name={photo.filename} src={photo.url} onRemove={() => onChange({ photos: pin.photos.filter(item => item.url !== photo.url) })} />)}
                {waitingPhotos.map(file => <PhotoRow key={file.id} name={`${file.filename} (on this phone)`} blob={file.blob} onRemove={() => onRemoveWaitingPhoto(file.id)} />)}
              </ul>
            )}
          </Question>
          <p className="font-body text-body-sm text-muted-foreground">Avoid photos that show names, unit numbers or private information.</p>
          {photoNeeded && photoCount === 0 && <ToggleRow id={id('no-photo')} label="Couldn’t take a photo" checked={pin.photoSkipped} onChange={photoSkipped => onChange({ photoSkipped })} />}
          {has('Rats') && (
            <PestSection title="Rodent activity">
              <Question ask="signs" problem={pin.signs.length ? null : problem} label="What did you find?" hint="Choose each sign, then give it a level so supervisors can review it.">
                <SignLevelList options={rodentOptions} labels={RODENT_SIGN_LABELS} signs={pin.signs} levels={pin.signLevels} onChange={(next, signLevels) => onChange({ signs: next, signLevels })} showMissing={problem?.question === 'signs'} counts={{ signs: COUNTED_SIGNS, labels: COUNT_LABELS }} />
              </Question>
              {toTreat && (
                <SpotField pin={pin} problem={problem} onChange={onChange} />
              )}
            </PestSection>
          )}
          {has('Mosquitoes') && (
            <PestSection title="Mosquito activity" note={`${LOG_ACTIVITY_COPY.mosquitoAlert} Standing water is assumed. Log water sources where mosquitoes are present; adult mosquitoes are not collected here.`}>
              <Question ask="waterSources" problem={problem} label="Which water source has mosquitoes?" hint="Choose all that apply.">
                <MultiChips name="Which water source has mosquitoes?" options={WATER_SOURCES} value={pin.waterSources} onChange={next => onChange(pickWaterSources(pin, next))} />
                {pin.waterSources.includes('Other') && <Described><Input aria-label="Describe where the water is" data-answer-here className={fieldInputClass} value={pin.waterOther} maxLength={100} placeholder="Example: birdbath or planter" onChange={event => onChange({ waterOther: event.target.value })} /></Described>}
              </Question>
              <Question ask="lifeStages" problem={problem} label="Life stage" hint="Choose all that apply.">
                <MultiChips name="Life stage" options={TECHNICIAN_LIFE_STAGES} value={TECHNICIAN_LIFE_STAGES.filter(item => pin.lifeStages.includes(item))} onChange={next => onChange({ lifeStages: TECHNICIAN_LIFE_STAGES.filter(item => next.includes(item)) })} />
              </Question>
              {isFailedBasin(pin) && (
                <>
                  <Banner tone="info" className="p-md">Pestec treats catch basins every month, so larvae or pupae here mean the treatment failed.</Banner>
                  {!toTreat && <SpotField pin={pin} problem={problem} onChange={onChange} />}
                </>
              )}
              <Question ask="mosquitoLevel" problem={problem} label="How many mosquitoes?">
                <ChoiceChips name="How many mosquitoes?" columns={3} options={SIGN_LEVELS} value={pin.mosquitoLevel || null} onChange={mosquitoLevel => onChange({ mosquitoLevel })} />
              </Question>
              <Question ask="pesticideApplied" problem={problem} label="Did you apply pesticide?">
                <ChoiceChips name="Did you apply pesticide?" options={['No', 'Yes'] as const} value={pin.pesticideApplied || null} onChange={pesticideApplied => onChange({ pesticideApplied })} />
              </Question>
              {pin.pesticideApplied === 'Yes' && (
                <>
                  <Question ask="pesticides" problem={problem} label="Which did you apply?" hint="Choose both if you used both.">
                    <MultiChips name="Which did you apply?" options={PESTICIDE_CHOICES} value={pin.pesticides.map(item => item.product)} onChange={next => onChange({ pesticides: PESTICIDE_CHOICES.filter(item => next.includes(item)).map(item => pin.pesticides.find(used => used.product === item) ?? newPesticide(item, pin.waterSources, pin.sides.length)) })} />
                  </Question>
                  {pin.pesticides.map(item => {
                    // Only the product that still needs something shows the message.
                    const missing = problem?.question === 'pesticideUsed' && pesticideProblem([item]) === problem.message;
                    return (
                      <div key={item.product} data-question={missing ? 'pesticideUsed' : undefined} role="group" aria-label={item.product} aria-describedby={missing ? id('pesticide-error') : undefined} className="scroll-mt-20 space-y-4">
                        <PesticideFields item={item} id={id(`pesticide-${PESTICIDE_CHOICES.indexOf(item.product)}`)} onChange={next => onChange({ pesticides: pin.pesticides.map(used => (used.product === item.product ? { ...used, ...next } : used)) })} />
                        {missing && <p id={id('pesticide-error')} role="alert" className="text-label-sm font-medium text-destructive">{problem.message}</p>}
                      </div>
                    );
                  })}
                  {pin.pesticides.length > 0 && <p className="font-body text-body-sm text-muted-foreground">This application is saved with the map pin and listed in the PUR Log. Check the product and amount; only a supervisor can change them after saving.</p>}
                  {isBackdated(pin) && (
                    <Question ask="appliedAt" problem={problem} label="When did you apply it?" htmlFor={id('applied')}>
                      <DateTimePicker id={id('applied')} onUncommitted={appliedHalfTyped} value={pin.appliedAt || seenAt(pin) ? new Date(pin.appliedAt || seenAt(pin)) : undefined} onChange={date => onChange({ appliedAt: date ? format(date, "yyyy-MM-dd'T'HH:mm") : '' })} />
                    </Question>
                  )}
                </>
              )}
            </PestSection>
          )}
          {has('Cockroaches') && (
            <PestSection title="Cockroaches">
              <Question ask="roaches" problem={problem} label="Where are the cockroaches?" hint="Choose all that apply.">
                <MultiChips name="Where are the cockroaches?" options={ROACH_PLACES} value={pin.roachPlaces} onChange={next => onChange({ roachPlaces: ROACH_PLACES.filter(item => next.includes(item)) })} />
                {pin.roachPlaces.includes('Other') && <Described><Input aria-label="Describe where the cockroaches are" data-answer-here className={fieldInputClass} value={pin.roachOther} maxLength={100} onChange={event => onChange({ roachOther: event.target.value })} /></Described>}
              </Question>
            </PestSection>
          )}
          {has('Other pest') && (
            <PestSection title="Other">
              <Question ask="other" problem={problem} label="What was it?" htmlFor={id('other')}><Input id={id('other')} className={fieldInputClass} value={pin.otherPest} maxLength={200} placeholder="Example: mice" onChange={event => onChange({ otherPest: event.target.value })} /></Question>
            </PestSection>
          )}
          {address}
          {place && !place.settled && (
            <div data-question="location" className="-mx-4 scroll-mt-20 border-y p-4">
              <PinLocation name={id('place')} options={locationOptions(pin, place, listLoaded, pins, places)} value={place.choice} hint={placeHint(pin, place, listLoaded)} error={problem?.question === 'location' ? problem.message : undefined} onChange={next => onChange({ place: next })} />
            </div>
          )}
          <Disclosure bodyClassName="space-y-4" label="More details (optional)">
              <Field label="Address" htmlFor={id('location')} hint="The name of this pin, and of a new location made from it. Changing it doesn’t move the pin on the map."><Input id={id('location')} className={fieldInputClass} value={pin.location} placeholder={pinTitle(pin)} maxLength={300} onChange={event => onChange({ location: event.target.value })} /></Field>
              <Field label="Cross street" htmlFor={id('cross')}><Input id={id('cross')} className={fieldInputClass} value={pin.crossStreet} maxLength={200} onChange={event => onChange({ crossStreet: event.target.value })} /></Field>
              {!pin.pesticideOnly && <>
                <Field label="Food or garbage sources" htmlFor={id('food')} hint={`${LOG_ACTIVITY_COPY.pestecVisible} Leave out names and contact details.`} count={{ current: pin.foodAndGarbageSources.length, max: 5000 }}><Textarea id={id('food')} className={fieldTextareaClass} rows={2} maxLength={5000} value={pin.foodAndGarbageSources} onChange={event => onChange({ foodAndGarbageSources: event.target.value })} /></Field>
                <Field label="Harborage sites" htmlFor={id('harborage')} hint={`${LOG_ACTIVITY_COPY.pestecVisible} Leave out names and contact details.`} count={{ current: pin.harborageSitesObserved.length, max: 5000 }}><Textarea id={id('harborage')} className={fieldTextareaClass} rows={2} maxLength={5000} value={pin.harborageSitesObserved} onChange={event => onChange({ harborageSitesObserved: event.target.value })} /></Field>
              </>}
              <div className="rounded-lg bg-muted p-3">
              <Field label="Notes" htmlFor={id('notes')} hint={LOG_ACTIVITY_COPY.staffOnly} count={{ current: pin.details.length, max: 5000 }}><Textarea id={id('notes')} className={`${fieldTextareaClass} bg-background`} rows={3} maxLength={5000} value={pin.details} onChange={event => onChange({ details: event.target.value })} /></Field>
              </div>
          </Disclosure>
        </fieldset>
      )}
    </>
  );
}

/**
 * When it was seen: one date on the pin for every pest, starting as the day the pin was dropped.
 * Mosquitoes always get a time; other activity gets one when a photo supplied it. A mosquito pin the phone
 * isn't at is never stamped as seen now by itself: the technician says so, or enters when.
 */
function WhenSeen({ pin, problem, id, onChange, onHalfTypedDate }: { pin: DraftPin; problem: PinProblem | null; id: (name: string) => string; onChange: (next: Partial<DraftPin>) => void; onHalfTypedDate: (pinId: string, halfTyped: boolean) => void }) {
  const halfTyped = useCallback((value: boolean) => onHalfTypedDate(pin.id, value), [onHalfTypedDate, pin.id]);
  const timed = pin.pests.includes('Mosquitoes') || Boolean(pin.seenTime);
  const backdated = isBackdated(pin);
  const dropTime = clockOf(pin.loggedAt);
  /** With a good date, anything still wrong is the time. */
  const dateFine = pin.dateObserved !== '' && pin.dateObserved <= localDay(Date.now());
  const unsure = timed && !backdated && !pin.seenNow;
  return (
    <Question ask="when" problem={problem} label={pin.pesticideOnly ? 'Date applied' : timed ? 'Date and time seen' : 'Date seen'} htmlFor={id('seen-day')} hint={pin.pesticideOnly ? 'Starts as today. Change it if you applied this earlier.' : 'Starts as when you began this entry. Change it if you saw this earlier.'}>
      <div className="flex flex-wrap items-center gap-2">
        <DatePicker id={id('seen-day')} className="w-auto min-w-[9.5rem]" value={pin.dateObserved ? parse(pin.dateObserved, 'yyyy-MM-dd', new Date()) : undefined} aria-invalid={problem?.question === 'when'} onUncommitted={halfTyped} onChange={date => {
          const dateObserved = date ? format(date, 'yyyy-MM-dd') : '';
          onChange({ dateObserved, ...(pin.pesticideOnly && pin.appliedAt && dateObserved ? { appliedAt: appliedAtOn(dateObserved, Number.isNaN(Date.parse(pin.appliedAt)) ? '' : clockOf(pin.appliedAt)) } : {}) });
        }} />
        {timed && (
          <Described><Input
            type="time" aria-label="Time seen" data-answer-here={(backdated && dateFine) || undefined} className={`${fieldInputClass} w-auto min-w-[7.5rem]`}
            value={pin.seenTime || (backdated || unsure ? '' : dropTime)}
            onChange={event => onChange(changeSeenTime(pin, event.target.value))}
          /></Described>
        )}
        {backdated && <BackdatedPill />}
      </div>
      {unsure && (
        <Banner action={<Described><Button type="button" variant="outline" data-answer-here onClick={() => onChange({ seenNow: true })}>Seen just now</Button></Described>}>
          The app can’t tell that you are at this pin. Did you see the mosquitoes just now?
        </Banner>
      )}
    </Question>
  );
}

/** Existing locations nearby first, nearest first, then new ones, then leaving it to a supervisor. */
function locationOptions(pin: DraftPin, { nearby, shared, choice }: PinPlace, listLoaded: boolean, pins: readonly DraftPin[], places: ActivityDraft['places']) {
  const own = newPlace(pin.id, pins, places);
  const near = nearby.slice(0, 6);
  const picked = nearby.find(location => choice === `id:${location.id}`);
  if (picked && !near.includes(picked)) near.push(picked);
  return [
    ...near.map(nearbyOption),
    ...shared.map(place => ({ value: `new:${place.key}`, title: place.address, detail: `New ${typeNoun(place.type ?? plainType(place.kind))}, same as another pin` })),
    ...(own ? [{ value: `new:${pin.id}`, title: `New location: ${own.address}`, detail: own.type ?? plainType(own.kind) }] : []),
    // Only when there is no list to choose from, such as with no signal, or no address to name a new location.
    ...(listLoaded ? (own ? [] : [{ value: 'later', title: 'No saved location', detail: 'If no location matches, this pin is saved without one. Tell a supervisor if it needs to be linked.' }]) : [{ value: 'later', title: 'Match it later', detail: 'The app will try to match this pin when it syncs. If no location matches, tell a supervisor.' }]),
  ];
}

/**
 * A small picture of the photo, so the technician can see it is the right one. The file name is still read out,
 * and shows when the phone can't draw the picture.
 */
function PhotoRow({ name, src, blob, onRemove }: { name: string; src?: string; blob?: Blob; onRemove: () => void }) {
  const [held, setHeld] = useState('');
  const [broken, setBroken] = useState(false);
  // The phone's own copy of a photo that hasn't been sent yet.
  useEffect(() => {
    if (!blob) return;
    const picture = URL.createObjectURL(blob);
    setHeld(picture);
    return () => URL.revokeObjectURL(picture);
  }, [blob]);
  const picture = blob ? held : src;
  const shown = Boolean(picture) && !broken;
  return (
    <li className="flex max-w-full items-center gap-1 rounded bg-muted/50 p-1 font-body text-body-sm">
      <span className="grid min-h-tap w-tap shrink-0 place-items-center overflow-hidden rounded bg-muted">
        {shown
          ? <img src={picture} alt="" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setBroken(true)} />
          : <ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
      </span>
      <span className={shown ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{name}</span>
      <PlainTooltip label="Remove photo">
        <Button type="button" variant="ghost" size="icon" className="shrink-0" onClick={onRemove} aria-label={`Remove ${name}`}><X className="h-4 w-4" aria-hidden="true" /></Button>
      </PlainTooltip>
    </li>
  );
}
